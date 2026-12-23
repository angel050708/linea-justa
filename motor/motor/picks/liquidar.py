"""Marca el resultado de lo publicado. Todo pick cuenta, siga vigente o no."""

import logging

from motor.config import COMBINADAS, ESTADISTICAS

log = logging.getLogger(__name__)


def resultado(lado: str, linea: float | None, valor: float) -> str:
    """`valor`: total de la jugada, o margen a favor del lado elegido."""
    if lado in ("local", "visita"):
        diferencia = valor + (linea or 0)
    else:
        diferencia = (valor - linea) * (1 if lado == "mas" else -1)
    return "nula" if diferencia == 0 else "gana" if diferencia > 0 else "pierde"


def _valor(p: dict) -> float | None:
    if p["mercado"] in ESTADISTICAS:
        return float(sum(p[c] for c in COMBINADAS.get(p["mercado"], (p["mercado"],)))) if p["min"] else None
    if p["mercado"] == "total":
        return float(p["marcador_local"] + p["marcador_visita"])
    margen = p["marcador_local"] - p["marcador_visita"]
    return float(margen if p["lado"] == "local" else -margen)


def liquidar(con) -> int:
    pendientes = con.execute(
        "select k.id, k.mercado, k.lado, k.linea, k.cuota_publicada as cuota, k.creado, p.marcador_local, p.marcador_visita,"
        " j.min, j.pts, j.reb, j.ast, j.fg3, j.stl, j.blk, j.tov, c.cuota as cierre"
        " from picks k join partidos p on p.id = k.partido_id"
        " left join jugador_partidos j on j.partido_id = k.partido_id and j.jugador_id = k.jugador_id"
        " left join lateral (select cuota from cuotas_vigentes q where q.partido_id = k.partido_id"
        "   and q.jugador_id is not distinct from k.jugador_id and q.mercado = k.mercado and q.lado = k.lado"
        "   and q.linea is not distinct from k.linea and q.casa = k.casa_publicada and q.vista > k.precio_en"
        "   and q.vista <= p.inicio order by q.vista desc limit 1) c on true"
        " where k.resultado = 'pendiente' and p.estado = 'final' and p.marcador_local is not null"
        # El marcador puede llegar antes que las estadísticas.
        " and exists (select 1 from jugador_partidos x where x.partido_id = k.partido_id)"
    ).fetchall()
    for p in pendientes:
        valor = _valor(p)
        fin = "nula" if valor is None else resultado(p["lado"], p["linea"], valor)
        clv = p["cuota"] / p["cierre"] - 1 if p["cuota"] and p["cierre"] else None
        con.execute(
            "update picks set resultado = %s, valor_real = %s, cuota_cierre = %s, clv = %s, liquidado = now() where id = %s",
            (fin, valor, p["cierre"], clv, p["id"]),
        )
    con.execute(
        "update picks k set resultado = 'nula', liquidado = now() from partidos p where p.id = k.partido_id"
        " and k.resultado = 'pendiente' and p.estado = 'programado' and p.inicio < now() - interval '3 days'"
        # Solo si el calendario está al día: con la fuente caída, un partido jugado también se ve programado.
        " and exists (select 1 from partidos f where f.estado = 'final' and f.fecha > p.fecha + 1)"
    )
    con.execute(
        "update parlays y set resultado = r.fin from (select a.parlay_id, case"
        "   when bool_or(k.resultado = 'pierde') then 'pierde' when bool_or(k.resultado = 'pendiente') then 'pendiente'"
        "   when bool_and(k.resultado = 'nula') then 'nula' else 'gana' end as fin"
        "   from parlay_patas a join picks k on k.id = a.pick_id group by a.parlay_id) r"
        " where r.parlay_id = y.id and y.resultado = 'pendiente' and r.fin <> 'pendiente'"
    )
    log.info("picks liquidados: %d", len(pendientes))
    return len(pendientes)
