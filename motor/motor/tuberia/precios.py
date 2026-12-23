"""Corrida ligera: captura precios, recalcula el precio justo y rehace picks y parlays. No toca el modelo."""

import logging
from datetime import UTC, datetime

from motor.bd.conexion import conectar
from motor.mercado import captura, evaluar
from motor.modelos.parlay import correlaciones
from motor.picks import parlays, seleccion
from motor.tuberia import tablas

log = logging.getLogger(__name__)


def _lineas(con, ids: list[int]) -> list[dict]:
    return con.execute(
        "select l.*, m.disponible, n.casas from lineas_mercado l"
        " left join lateral (select disponible from cuotas_vigentes c where c.partido_id = l.partido_id"
        "   and c.jugador_id is not distinct from l.jugador_id and c.mercado = l.mercado and c.lado = l.lado"
        "   and c.linea is not distinct from l.linea and c.casa = l.mejor_casa) m on true"
        " left join lateral (select count(*) as casas from cuotas_vigentes c where c.partido_id = l.partido_id"
        "   and c.jugador_id is not distinct from l.jugador_id and c.mercado = l.mercado and c.lado = l.lado"
        "   and c.linea is not distinct from l.linea) n on true"
        " where l.partido_id = any(%s)",
        (ids,),
    ).fetchall()


def _proyecciones(con, ids: list[int]) -> dict[tuple, dict]:
    filas = con.execute(
        "select partido_id, jugador_id, estadistica, estado_jugador, promedio_temporada, promedio_10, factores"
        " from proyecciones where partido_id = any(%s)", (ids,)
    )  # fmt: skip
    return {(f["partido_id"], f["jugador_id"], f["estadistica"]): f for f in filas}


def aplicar(con, corrida: int, ahora: datetime) -> int:
    """Devuelve cuántos picks quedan vigentes."""
    captura.capturar(con, ahora)
    ids = [f["partido_id"] for f in con.execute(
        "select x.partido_id from proyecciones_partido x join partidos p on p.id = x.partido_id"
        " where p.estado = 'programado' and p.inicio > %s", (ahora,))]  # fmt: skip
    if not ids:
        return 0
    ev = evaluar.publicar(con, ids)
    elegidos = seleccion.elegir(_lineas(con, ids), _proyecciones(con, ids))
    tablas.picks(con, corrida, ids, elegidos)
    fechas = sorted({p["fecha"] for p in ev.partidos.values()})
    armados = parlays.armar(con, ev, correlaciones(con))
    tablas.parlays(con, corrida, fechas, armados)
    log.info("picks %d (valor %d), parlays %d", len(elegidos), sum(p["tipo"] == "valor" for p in elegidos), len(armados))
    return len(elegidos)


def refrescar(ahora: datetime | None = None) -> None:
    ahora = ahora or datetime.now(UTC)
    with conectar() as con:
        fila = con.execute("select max(id) as id from corridas where estado = 'ok'").fetchone()
        if fila["id"] is None:
            return
        con.commit()
        aplicar(con, fila["id"], ahora)
        con.commit()
