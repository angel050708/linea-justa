"""Lo que solo hace el dueño. Cada cambio deja una línea de auditoría sin datos personales."""

import logging
import secrets

from motor.cuentas import errores, personas, sesiones

POR_PAGINA = 50
log = logging.getLogger("motor.auditoria")


def listar(con, buscar: str, desde: int) -> dict:
    cuentas = con.execute(
        "select count(*)::int as total, count(*) filter (where u.rol = 'dueno' or exists(select 1 from suscripciones s"
        " where s.usuario_id = u.id and s.desde <= now() and s.hasta > now()))::int as pro from usuarios u"
    ).fetchone()
    filas = con.execute(
        f"select {sesiones.PERSONA} from usuarios u"  # noqa: S608
        " where position(lower(%s) in u.usuario || ' ' || lower(u.nombre) || ' ' || lower(coalesce(u.correo, ''))) > 0"
        " or %s = '' order by u.creado desc, u.id desc limit %s offset %s",
        (buscar, buscar, POR_PAGINA, desde),
    )
    return {**cuentas, "personas": [sesiones.persona(f) for f in filas]}


def _bloquear(con, usuario_id: int) -> dict:
    fila = con.execute("select id, rol from usuarios where id = %s for update", (usuario_id,)).fetchone()
    if fila is None:
        raise errores.Rechazado(404, "no_encontrado", "No existe.")
    return fila


def dar_pro(con, dueno_id: int, usuario_id: int, dias: int, referencia: str | None) -> sesiones.Persona:
    """Los días se suman al final de lo que ya tenga."""
    _bloquear(con, usuario_id)
    con.execute(
        "with inicio as (select coalesce(max(hasta), now()) as desde from suscripciones"
        "  where usuario_id = %(u)s and hasta > now())"
        " insert into suscripciones (usuario_id, origen, referencia, desde, hasta, creada_por)"
        " select %(u)s, 'manual', %(ref)s, desde, desde + make_interval(days => %(dias)s), %(dueno)s from inicio",
        {"u": usuario_id, "ref": referencia, "dias": dias, "dueno": dueno_id},
    )
    log.info("admin=%s accion=dar_pro persona=%s dias=%s", dueno_id, usuario_id, dias)
    return personas.por_id(con, usuario_id)


def suspender(con, dueno_id: int, usuario_id: int, suspendida: bool) -> sesiones.Persona:
    if _bloquear(con, usuario_id)["rol"] == "dueno":
        raise errores.invalido("es_el_dueno", "La cuenta del dueño no se puede suspender.")
    con.execute("update usuarios set suspendida = %s where id = %s", (suspendida, usuario_id))
    if suspendida:
        sesiones.revocar_de(con, usuario_id)
    log.info("admin=%s accion=suspender persona=%s suspendida=%s", dueno_id, usuario_id, suspendida)
    return personas.por_id(con, usuario_id)


def crear_invitacion(con, dueno_id: int, usos: int, dias_pro: int, vence) -> dict:
    fila = con.execute(
        "insert into invitaciones (codigo, usos, dias_pro, vence, creada_por) values (%s, %s, %s, %s, %s) returning *",
        (secrets.token_urlsafe(9), usos, dias_pro, vence, dueno_id),
    ).fetchone()
    log.info("admin=%s accion=crear_invitacion usos=%s dias_pro=%s", dueno_id, usos, dias_pro)
    return fila


def invitaciones(con) -> list[dict]:
    return con.execute("select * from invitaciones order by creada desc, codigo limit 200").fetchall()
