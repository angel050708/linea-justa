"""Consultas que comparten varias rutas."""

from collections.abc import Iterator
from datetime import date, datetime
from zoneinfo import ZoneInfo

import psycopg
from fastapi import Request

from motor.api import esquemas as e

ESTE = ZoneInfo("America/New_York")


def conexion(request: Request) -> Iterator[psycopg.Connection]:
    with request.app.state.pool.connection() as con:
        yield con


def hoy_este() -> date:
    return datetime.now(ESTE).date()


def fecha_por_defecto(con) -> date:
    """La próxima fecha con partidos sin terminar; si no hay, la última con partidos."""
    hoy = hoy_este()
    fila = con.execute(
        "select coalesce("
        # Pasada la medianoche del Este puede seguir jugándose lo de ayer.
        " (select min(p.fecha) from partidos p join vivo_partidos v on v.partido_id = p.id"
        "   where v.estado in ('en_vivo','descanso') and p.estado <> 'final' and p.fecha >= %s::date - 1),"
        " (select min(fecha) from partidos where fecha >= %s and estado <> 'final'),"
        " (select max(fecha) from partidos)) as fecha",
        (hoy, hoy),
    ).fetchone()
    return fila["fecha"] or hoy


def fecha_con_partidos_por_jugar(con) -> date:
    fila = con.execute("select min(fecha) as fecha from partidos where estado = 'programado' and inicio > now()").fetchone()
    return fila["fecha"] or fecha_por_defecto(con)


def ultima_captura(con) -> datetime | None:
    return con.execute("select max(momento) as m from capturas where error is null").fetchone()["m"]


# Lo que aún no empieza va primero en toda lista.
EMPEZADO = "(p.estado <> 'programado' or p.inicio <= now())"


def equipos_por_id(con) -> dict[int, e.Equipo]:
    filas = con.execute("select id, abrev, nombre, ciudad, color, color_alt from equipos order by abrev")
    return {f["id"]: e.Equipo(**f) for f in filas}


def jugador_breve(fila: dict) -> e.JugadorBreve:
    return e.JugadorBreve(
        id=fila["jugador_id"],
        nombre=fila["jugador_nombre"],
        posicion=fila["jugador_posicion"],
        equipo_id=fila["jugador_equipo_id"],
        dorsal=fila["jugador_dorsal"],
    )


COLUMNAS_JUGADOR = (
    "j.id as jugador_id, j.nombre as jugador_nombre, j.posicion as jugador_posicion, j.equipo_id as jugador_equipo_id,"
    " j.dorsal as jugador_dorsal"
)

_PROYECCIONES = (
    "select pr.partido_id, pr.rival_id, pr.es_local, pr.estadistica, pr.media, pr.minutos,"  # noqa: S608
    " pr.estado_jugador, pr.prob_jugar, pr.pmf, pr.pmf_modelo, pr.con_mercado,"
    " pr.linea_referencia, pr.prob_mas, pr.promedio_temporada,"
    " pr.promedio_10 as promedio10, pr.factores, "
    + COLUMNAS_JUGADOR
    + " from proyecciones pr join jugadores j on j.id = pr.jugador_id"
    " join partidos p on p.id = pr.partido_id"
)


def proyecciones(con, condicion: str, parametros: tuple) -> list[e.Proyeccion]:
    """`condicion` es SQL fijo del código, nunca texto del usuario."""
    filas = con.execute(
        f"{_PROYECCIONES} where {condicion} order by p.inicio, pr.media desc, pr.jugador_id",
        parametros,  # noqa: S608
    )
    return [e.Proyeccion(**f, media_modelo=_media(f["pmf_modelo"]), jugador=jugador_breve(f)) for f in filas]


def _media(pmf: list[float] | None) -> float | None:
    total = sum(pmf or [])
    return sum(k * p for k, p in enumerate(pmf)) / total if total else None
