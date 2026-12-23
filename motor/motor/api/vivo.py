"""Marcador y estadísticas del momento."""

from collections import defaultdict
from datetime import date

from motor.api import comun
from motor.api import esquemas as e
from motor.api.errores import NoEncontrado

_ACTIVOS = ("en_vivo", "descanso")
# Sin noticias en este tiempo con el partido en juego, el dato se marca atrasado.
_VIEJO = "v.actualizado < now() - interval '2 minutes'"
_PARTIDOS = (
    "select p.id, p.inicio, p.estado as estado_partido, p.local_id, p.visita_id, p.marcador_local, p.marcador_visita,"  # noqa: S608
    " v.estado, v.periodo, v.reloj, v.puntos_local, v.puntos_visita, v.posesion, v.ultima_jugada, v.prob_local,"
    f" v.atrasado, v.actualizado, {_VIEJO} as viejo, coalesce(pp.prob_local_final, pp.prob_local) as prob_inicial"
    " from partidos p left join vivo_partidos v on v.partido_id = p.id"
    " left join proyecciones_partido pp on pp.partido_id = p.id"
)


def estado_de(fila: dict) -> str:
    if fila["estado_partido"] == "final":
        return "final"
    return fila["estado"] or "programado"


def jornada(con, fecha: date | None) -> e.Vivo:
    fecha = fecha or comun.fecha_por_defecto(con)
    filas = con.execute(f"{_PARTIDOS} where p.fecha = %s order by p.inicio, p.id", (fecha,)).fetchall()
    jugadores = _jugadores(con, [f["id"] for f in filas])
    equipos = comun.equipos_por_id(con)
    partidos = [_partido(f, equipos, _destacados(jugadores[f["id"]])) for f in filas]
    # En esta pantalla lo que está en juego va primero.
    partidos.sort(key=lambda p: {"en_vivo": 0, "descanso": 0, "programado": 1, "final": 2}[p.estado])
    momentos = [f["actualizado"] for f in filas if f["actualizado"]]
    return e.Vivo(fecha=fecha, actualizado=max(momentos, default=None), partidos=partidos)


def partido(con, partido_id: int) -> e.PartidoVivoDetalle:
    fila = con.execute(f"{_PARTIDOS} where p.id = %s", (partido_id,)).fetchone()
    if fila is None:
        raise NoEncontrado()
    detalle = con.execute(
        "select por_periodo, jugadas from vivo_partidos where partido_id = %s", (partido_id,)
    ).fetchone() or {"por_periodo": [], "jugadas": []}
    jugadores = _jugadores(con, [partido_id])[partido_id]
    base = _partido(fila, comun.equipos_por_id(con), _destacados(jugadores))
    return e.PartidoVivoDetalle(
        **dict(base),
        jugadores=[_jugador(j) for j in jugadores],
        por_periodo=detalle["por_periodo"],
        jugadas=sorted(detalle["jugadas"], key=lambda j: j["orden"], reverse=True)[:60],
    )


def _jugadores(con, partidos: list[int]) -> dict[int, list[dict]]:
    filas = con.execute(
        "select vj.*, " + comun.COLUMNAS_JUGADOR + " from vivo_jugadores vj join jugadores j on j.id = vj.jugador_id"  # noqa: S608
        " where vj.partido_id = any(%s) order by vj.equipo_id, vj.titular desc, vj.pts desc, vj.jugador_id",
        (partidos,),
    )
    por_partido = defaultdict(list)
    for f in filas:
        por_partido[f["partido_id"]].append(f)
    return por_partido


def _destacados(jugadores: list[dict]) -> list[dict]:
    """Los dos con más puntos de cada equipo."""
    cuenta, elegidos = defaultdict(int), []
    for j in sorted(jugadores, key=lambda j: (-j["pts"], j["jugador_id"])):
        if cuenta[j["equipo_id"]] < 2:
            cuenta[j["equipo_id"]] += 1
            elegidos.append(j)
    return elegidos


def _jugador(f: dict) -> e.JugadorVivo:
    return e.JugadorVivo(**{**f, "jugador": comun.jugador_breve(f)})


def _partido(f: dict, equipos: dict, destacados: list[dict]) -> e.PartidoVivo:
    estado = estado_de(f)
    marcador = None
    if f["estado"] is not None and estado != "programado":
        marcador = e.Marcador(local=f["puntos_local"], visita=f["puntos_visita"])
    if estado == "final" and f["marcador_local"] is not None and f["marcador_visita"] is not None:
        marcador = e.Marcador(local=f["marcador_local"], visita=f["marcador_visita"])
    activo = estado in _ACTIVOS
    return e.PartidoVivo(
        partido_id=f["id"],
        inicio=f["inicio"],
        local=equipos[f["local_id"]],
        visita=equipos[f["visita_id"]],
        estado=estado,
        periodo=f["periodo"] or 0,
        reloj=f["reloj"] or "",
        marcador=marcador,
        posesion=f["posesion"] if activo else None,
        ultima_jugada=f["ultima_jugada"],
        prob_local=f["prob_local"],
        prob_local_inicial=f["prob_inicial"],
        atrasado=activo and bool(f["atrasado"] or f["viejo"]),
        destacados=[_jugador(j) for j in destacados],
    )
