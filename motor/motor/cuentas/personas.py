"""Entrar, registrarse, cambiar la contraseña y borrarse."""

import logging
from datetime import datetime

import psycopg

from motor.cuentas import claves, errores, intentos, sesiones

MODOS = ("cerrado", "invitacion", "abierto")
log = logging.getLogger("motor.auditoria")


def _sesion(con, usuario_id: int) -> tuple[str, datetime, sesiones.Persona]:
    token, vence = sesiones.crear(con, usuario_id)
    return token, vence, por_id(con, usuario_id)


def por_id(con, usuario_id: int) -> sesiones.Persona | None:
    fila = con.execute(f"select {sesiones.PERSONA} from usuarios u where u.id = %s", (usuario_id,)).fetchone()  # noqa: S608
    return sesiones.persona(fila) if fila else None


def entrar(pool, quien: str, clave: str, ip: str) -> tuple[str, datetime, sesiones.Persona]:
    quien = quien.strip().lower()
    with pool.connection() as con:
        fila = con.execute(
            "select id, clave_hash, suspendida from usuarios where usuario = %s or lower(correo) = %s"
            " order by usuario = %s desc limit 1",
            (quien, quien, quien),
        ).fetchone()
        cuenta = fila["id"] if fila else quien
        propia = intentos.llave("cuenta-ip", f"{cuenta}|{ip}")
        intentos.anotar(
            con,
            (propia, intentos.POR_CUENTA_E_IP),
            (intentos.llave("cuenta", cuenta), intentos.POR_CUENTA),
            (intentos.llave("ip", ip), intentos.POR_IP),
        )
    # La conexión se suelta antes del scrypt, que es lento.
    if fila is None:
        claves.gastar_igual(clave)
        raise errores.credenciales()
    if not claves.verificar(clave, fila["clave_hash"]) or fila["suspendida"]:
        log.warning("entrada rechazada persona=%s", fila["id"])
        raise errores.credenciales()
    with pool.connection() as con:
        intentos.perdonar(con, propia)
        return _sesion(con, fila["id"])


def registrar(pool, modo: str, datos: dict, ip: str) -> tuple[str, datetime, sesiones.Persona]:
    """`datos`: usuario, nombre, correo, clave, invitacion."""
    if modo == "cerrado":
        raise errores.prohibido("registro_cerrado", "El registro está cerrado.")
    usuario, codigo = datos["usuario"], datos["invitacion"]
    if modo == "invitacion" and not codigo:
        raise errores.invalido("invitacion_invalida", "Necesitas un código de invitación válido.")
    claves.revisar_nueva(datos["clave"], usuario)
    with pool.connection() as con:
        intentos.anotar(con, (intentos.llave("registro", ip), intentos.REGISTROS_POR_IP))
    cifrada = claves.cifrar(datos["clave"])
    # Todo en una transacción: si el usuario ya existe, la invitación no se gasta.
    with pool.connection() as con, con.transaction():
        dias = _gastar_invitacion(con, codigo) if codigo else 0
        try:
            with con.transaction():
                nuevo = con.execute(
                    "insert into usuarios (usuario, nombre, correo, clave_hash) values (%s, %s, %s, %s) returning id",
                    (usuario, datos["nombre"], datos["correo"], cifrada),
                ).fetchone()["id"]
        except psycopg.errors.UniqueViolation as error:
            if error.diag.constraint_name == "usuarios_usuario_key":
                raise errores.invalido("usuario_ocupado", "Ese nombre de usuario ya está en uso.") from error
            raise errores.invalido("no_se_pudo", "No se pudo crear la cuenta con esos datos.") from error
        if dias:
            con.execute(
                "insert into suscripciones (usuario_id, origen, referencia, hasta)"
                " values (%s, 'invitacion', %s, now() + make_interval(days => %s))",
                (nuevo, codigo, dias),
            )
        return _sesion(con, nuevo)


def _gastar_invitacion(con, codigo: str) -> int:
    """Devuelve los días de Pro. La condición va en el propio update: no se puede gastar de más."""
    fila = con.execute(
        "update invitaciones set usados = usados + 1"
        " where codigo = %s and usados < usos and (vence is null or vence > now()) returning dias_pro",
        (codigo,),
    ).fetchone()
    if fila is None:
        raise errores.invalido("invitacion_invalida", "Necesitas un código de invitación válido.")
    return fila["dias_pro"]


def _comprobar_clave(pool, persona: sesiones.Persona, clave: str) -> None:
    # Con llave propia: los intentos de entrar que hagan otros no estorban aquí.
    cuenta = intentos.llave("clave", persona.id)
    with pool.connection() as con:
        intentos.anotar(con, (cuenta, intentos.POR_CLAVE))
        guardada = con.execute("select clave_hash from usuarios where id = %s", (persona.id,)).fetchone()["clave_hash"]
    if not claves.verificar(clave, guardada):
        raise errores.invalido("clave_incorrecta", "La contraseña actual no es correcta.")
    with pool.connection() as con:
        intentos.perdonar(con, cuenta)


def cambiar_clave(pool, persona: sesiones.Persona, actual: str, nueva: str) -> tuple[str, datetime, sesiones.Persona]:
    """Cierra todas las sesiones, también esta por si alguien copió su token, y abre una nueva."""
    claves.revisar_nueva(nueva, persona.usuario)
    _comprobar_clave(pool, persona, actual)
    cifrada = claves.cifrar(nueva)
    with pool.connection() as con, con.transaction():
        con.execute("update usuarios set clave_hash = %s where id = %s", (cifrada, persona.id))
        sesiones.revocar_de(con, persona.id)
        return _sesion(con, persona.id)


def borrar(pool, persona: sesiones.Persona, clave: str) -> None:
    if persona.rol == "dueno":
        raise errores.invalido("es_el_dueno", "La cuenta del dueño no se puede borrar.")
    _comprobar_clave(pool, persona, clave)
    with pool.connection() as con:
        # Sesiones, suscripciones, usos y boletas se van en cascada.
        con.execute("delete from usuarios where id = %s", (persona.id,))
    log.info("cuenta borrada persona=%s", persona.id)
