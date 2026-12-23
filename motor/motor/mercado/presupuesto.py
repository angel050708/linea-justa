"""Reparto de los créditos mensuales de The Odds API entre los días que quedan."""

import calendar
from datetime import datetime

import psycopg

PROVEEDOR = "the_odds_api"


def disponibles_hoy(
    mensuales: int, gastado_mes: int, gastado_hoy: int, restantes: int | None, ahora: datetime, costo_minimo: int
) -> int:
    """Créditos que todavía se pueden gastar hoy (UTC)."""
    libres = mensuales - gastado_mes
    if restantes is not None:
        libres = min(libres, restantes)
    if libres < costo_minimo:
        return 0
    dias = calendar.monthrange(ahora.year, ahora.month)[1] - ahora.day + 1
    cupo = (libres + gastado_hoy) // dias - gastado_hoy
    # Con un presupuesto chico el cupo diario no alcanza ni para un partido: se permite uno.
    if cupo < costo_minimo and gastado_hoy == 0:
        return costo_minimo
    return max(cupo, 0)


def leer_uso(con: psycopg.Connection, ahora: datetime) -> tuple[int, int, int | None]:
    """(gastado en el mes, gastado hoy, restantes según el proveedor)."""
    inicio_mes = ahora.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    inicio_dia = ahora.replace(hour=0, minute=0, second=0, microsecond=0)
    fila = con.execute(
        "select coalesce(sum(creditos), 0)::int as mes,"
        " coalesce(sum(creditos) filter (where momento >= %s), 0)::int as hoy,"
        " (array_agg(restantes order by momento desc, id desc)"
        "   filter (where restantes is not null))[1] as restantes"
        " from uso_api where proveedor = %s and momento >= %s",
        (inicio_dia, PROVEEDOR, inicio_mes),
    ).fetchone()
    return fila["mes"], fila["hoy"], fila["restantes"]


def anotar_uso(con: psycopg.Connection, creditos: int, restantes: int | None, momento: datetime) -> None:
    con.execute(
        "insert into uso_api (proveedor, creditos, restantes, momento) values (%s, %s, %s, %s)",
        (PROVEEDOR, creditos, restantes, momento),
    )
