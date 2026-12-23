"""Frenos por cuenta y por IP. No hay un tope global: nadie puede dejar fuera a los demás."""

import hashlib

from motor.cuentas import errores

# El tope estricto es por cuenta y dirección: así nadie le cierra la puerta a otro mandando claves malas.
POR_CUENTA_E_IP = (10, "15 minutes")
# El de la cuenta entera es alto: solo frena a quien prueba desde muchas direcciones a la vez.
POR_CUENTA = (200, "15 minutes")
POR_CLAVE = (10, "15 minutes")
POR_IP = (30, "15 minutes")
REGISTROS_POR_IP = (10, "1 hour")


def llave(clase: str, valor: object) -> str:
    """No se guardan nombres ni direcciones, solo su huella."""
    return f"{clase}:{hashlib.sha256(str(valor).encode()).hexdigest()[:32]}"


def anotar(con, *frenos: tuple[str, tuple[int, str]]) -> None:
    """Cuenta el intento antes de revisar la contraseña, para que en paralelo no se salte el tope."""
    con.execute("delete from intentos_entrada where momento < now() - interval '1 day'")
    for clave, (maximo, ventana) in sorted(frenos):
        con.execute("select pg_advisory_xact_lock(hashtext(%s))", (clave,))
        hechos = con.execute(
            "select count(*) as n from intentos_entrada where llave = %s and momento > now() - %s::interval",
            (clave, ventana),
        ).fetchone()["n"]
        if hechos >= maximo:
            raise errores.demasiados_intentos()
        con.execute("insert into intentos_entrada (llave) values (%s)", (clave,))


def perdonar(con, clave: str) -> None:
    con.execute("delete from intentos_entrada where llave = %s", (clave,))
