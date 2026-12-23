"""Usos diarios de las funciones limitadas."""

from contextlib import contextmanager
from datetime import UTC, datetime

from motor.cuentas import errores
from motor.cuentas.planes import FUNCIONES, dia_de_uso, limites
from motor.cuentas.sesiones import Persona


@contextmanager
def cupo(pool, persona: Persona, funcion: str):
    """Aparta un uso antes de trabajar y lo devuelve si el pedido falla."""
    dia = dia_de_uso(datetime.now(UTC))
    with pool.connection() as con:
        _apartar(con, persona.id, dia, funcion, limites(persona.plan).usos[funcion])
    try:
        yield
    except BaseException:
        with pool.connection() as con:
            con.execute(
                "update uso_diario set cuenta = cuenta - 1"
                " where usuario_id = %s and dia = %s and funcion = %s and cuenta > 0",
                (persona.id, dia, funcion),
            )
        raise


def _apartar(con, usuario_id: int, dia, funcion: str, limite: int | None) -> None:
    # Una sola sentencia: dos pedidos a la vez no pueden pasar del límite.
    fila = con.execute(
        "insert into uso_diario (usuario_id, dia, funcion, cuenta) values (%s, %s, %s, 1)"
        " on conflict (usuario_id, dia, funcion) do update set cuenta = uso_diario.cuenta + 1"
        " where %s::int is null or uso_diario.cuenta < %s::int returning cuenta",
        (usuario_id, dia, funcion, limite, limite),
    ).fetchone()
    if fila is None:
        raise errores.limite_diario()


def de_hoy(con, persona: Persona) -> list[dict]:
    hechos = {
        f["funcion"]: f["cuenta"]
        for f in con.execute(
            "select funcion, cuenta from uso_diario where usuario_id = %s and dia = %s",
            (persona.id, dia_de_uso(datetime.now(UTC))),
        )
    }
    topes = limites(persona.plan).usos
    return [{"funcion": f, "usados": hechos.get(f, 0), "limite": topes[f]} for f in FUNCIONES]
