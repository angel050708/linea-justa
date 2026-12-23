"""Resultado de lo que sigue cada persona. Primero con los datos en vivo; al día siguiente, con los oficiales."""

from motor.config import COMBINADAS, ESTADISTICAS
from motor.picks.liquidar import resultado


def _valor(j: dict) -> float | None:
    if j["mercado"] in ESTADISTICAS:
        partes = COMBINADAS.get(j["mercado"], (j["mercado"],))
        return float(sum(j[c] for c in partes)) if j["min"] else None
    if j["mercado"] == "total":
        return float(j["puntos_local"] + j["puntos_visita"])
    margen = j["puntos_local"] - j["puntos_visita"]
    return float(margen if j["lado"] == "local" else -margen)


def liquidar_boletas(con, partido_ids: list[int]) -> int:
    """Se puede repetir: si la estadística oficial corrige a la de anoche, el resultado cambia."""
    oficial = "x.partido_id is not null"
    campos = ", ".join(f"case when {oficial} then x.{c} else v.{c} end as {c}" for c in
                       ("min", "pts", "reb", "ast", "fg3", "stl", "blk", "tov"))  # fmt: skip
    filas = con.execute(
        f"select j.boleta_id, j.orden, j.mercado, j.lado, j.linea, {campos},"  # noqa: S608
        " exists(select 1 from jugador_partidos y where y.partido_id = j.partido_id) as con_oficial,"
        " coalesce(p.marcador_local, w.puntos_local) as puntos_local, coalesce(p.marcador_visita, w.puntos_visita) as puntos_visita"
        " from boleta_jugadas j join partidos p on p.id = j.partido_id left join vivo_partidos w on w.partido_id = j.partido_id"
        " left join jugador_partidos x on x.partido_id = j.partido_id and x.jugador_id = j.jugador_id"
        " left join vivo_jugadores v on v.partido_id = j.partido_id and v.jugador_id = j.jugador_id"
        " where j.partido_id = any(%s) and (p.estado = 'final' and p.marcador_local is not null or w.estado = 'final')",
        (partido_ids,),
    ).fetchall()
    for f in filas:
        valor = _valor(f)
        if valor is None and f["mercado"] in ESTADISTICAS and not f["con_oficial"]:
            continue  # Puede ser que la fuente en vivo no lo reconoció: que no jugó solo lo dice el dato oficial.
        fin = "nula" if valor is None else resultado(f["lado"], f["linea"], valor)
        con.execute("update boleta_jugadas set resultado = %s, valor_real = %s where boleta_id = %s and orden = %s",
                    (fin, valor, f["boleta_id"], f["orden"]))  # fmt: skip
    _resumir(con, [f["boleta_id"] for f in filas])
    return len(filas)


def anular_abandonadas(con) -> int:
    """Un partido pospuesto o cancelado no llega nunca al final: a los dos días sus jugadas se devuelven."""
    filas = con.execute(
        "update boleta_jugadas j set resultado = 'nula' from partidos p where p.id = j.partido_id and j.resultado = 'pendiente'"
        " and p.estado <> 'final' and p.inicio < now() - interval '48 hours' returning j.boleta_id"
    ).fetchall()
    _resumir(con, [f["boleta_id"] for f in filas])
    return len(filas)


def _resumir(con, boletas: list[int]) -> None:
    con.execute(
        "update boletas b set resultado = r.fin from (select boleta_id, case when bool_or(resultado = 'pierde') then 'pierde'"
        "   when bool_or(resultado = 'pendiente') then 'pendiente' when bool_and(resultado = 'nula') then 'nula' else 'gana' end as fin"
        "   from boleta_jugadas where boleta_id = any(%s) group by boleta_id) r where r.boleta_id = b.id and b.resultado <> r.fin",
        (list(set(boletas)),),
    )
