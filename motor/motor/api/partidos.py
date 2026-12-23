"""Jornada y detalle de un partido."""

from collections import defaultdict
from datetime import date, timedelta
from statistics import median, median_low

from motor.api import comun, picks
from motor.api import esquemas as e
from motor.api.errores import NoEncontrado
from motor.cuentas.sesiones import Persona
from motor.mercado.margen import consenso

_PARTIDOS = (
    "select p.id, p.inicio, p.estado, p.local_id, p.visita_id, p.marcador_local, p.marcador_visita,"
    " v.estado as estado_vivo, v.puntos_local as vivo_local, v.puntos_visita as vivo_visita, p.inicio <= now() as empezado,"
    " pp.puntos_local, pp.puntos_visita, pp.margen, pp.total, pp.sigma_margen, pp.sigma_total,"
    " pp.prob_local, pp.ritmo, pp.descanso_local, pp.descanso_visita,"
    " pp.margen_final, pp.total_final, pp.prob_local_final"
    " from partidos p left join proyecciones_partido pp on pp.partido_id = p.id"
    " left join vivo_partidos v on v.partido_id = p.id"
)


def jornada(con, fecha: date | None) -> e.Jornada:
    fecha = fecha or comun.fecha_por_defecto(con)
    fechas = con.execute(
        "select distinct fecha from partidos where fecha between %s and %s order by fecha",
        (fecha - timedelta(days=7), fecha + timedelta(days=14)),
    ).fetchall()
    filas = con.execute(f"{_PARTIDOS} where p.fecha = %s order by {comun.EMPEZADO}, p.inicio, p.id", (fecha,)).fetchall()
    return e.Jornada(fecha=fecha, fechas=[f["fecha"] for f in fechas], partidos=_resumenes(con, filas))


def detalle(con, partido_id: int, quien: Persona) -> e.PartidoDetalle:
    fila = con.execute(f"{_PARTIDOS} where p.id = %s", (partido_id,)).fetchone()
    if fila is None:
        raise NoEncontrado()
    (resumen,) = _resumenes(con, [fila])
    return e.PartidoDetalle(
        **dict(resumen),
        equipos=_perfiles(con, fila),
        lesiones=_lesiones(con, fila),
        proyecciones=comun.proyecciones(con, "pr.partido_id = %s", (partido_id,)),
        picks=picks.de_partido(con, partido_id, quien),
    )


def _resumenes(con, filas: list[dict]) -> list[e.PartidoResumen]:
    if not filas:
        return []
    equipos = comun.equipos_por_id(con)
    mercados = _mercados(con, [f["id"] for f in filas])
    bajas = _bajas(con)
    resumenes = []
    for f in filas:
        estado = _estado(f)
        marcador = (f["marcador_local"], f["marcador_visita"])
        # Mientras el resultado no esté guardado vale el último marcador en vivo.
        if None in marcador and estado != "programado" and f["estado_vivo"] not in (None, "programado"):
            marcador = (f["vivo_local"], f["vivo_visita"])
        pendiente = estado != "final"
        resumenes.append(
            e.PartidoResumen(
                id=f["id"],
                inicio=f["inicio"],
                estado=estado,
                local=equipos[f["local_id"]],
                visita=equipos[f["visita_id"]],
                marcador=None if None in marcador else e.Marcador(local=marcador[0], visita=marcador[1]),
                proyeccion=_proyeccion(f),
                mercado=mercados.get(f["id"]),
                # Las lesiones guardadas son las de hoy: no dicen nada de un partido ya jugado.
                bajas=e.Bajas(
                    local=bajas.get(f["local_id"], 0) if pendiente else 0,
                    visita=bajas.get(f["visita_id"], 0) if pendiente else 0,
                ),
            )
        )
    return resumenes


def _estado(f: dict) -> str:
    """Un partido que ya empezó no puede parecer por jugar."""
    if "final" in (f["estado"], f["estado_vivo"]):
        return "final"
    return "en_juego" if f["empezado"] or f["estado_vivo"] in ("en_vivo", "descanso") else "programado"


def _bajas(con) -> dict[int, int]:
    filas = con.execute(
        "select j.equipo_id, count(*) as bajas from lesiones l join jugadores j on j.id = l.jugador_id"
        " where l.estado = 'fuera' group by j.equipo_id"
    )
    return {f["equipo_id"]: f["bajas"] for f in filas}


def _proyeccion(f: dict) -> e.ProyeccionPartido | None:
    if f["margen"] is None:
        return None
    margen, total, prob = f["margen_final"], f["total_final"], f["prob_local_final"]
    final = None
    if None not in (margen, total, prob):
        final = e.ProyeccionFinal(margen=margen, total=total, prob_local=prob)
    return e.ProyeccionPartido(**f, final=final)


def _mercados(con, ids: list[int]) -> dict[int, e.LineaMercado]:
    filas = con.execute(
        "select partido_id, casa, mercado, lado, linea, cuota from cuotas_vigentes"
        " where partido_id = any(%s) and jugador_id is null",
        (ids,),
    )
    por_partido = defaultdict(list)
    for f in filas:
        por_partido[f["partido_id"]].append(f)
    return {partido: _linea(cuotas) for partido, cuotas in por_partido.items()}


def _principales(cuotas: list[dict], mercado: str, lado: str, otro: str) -> list[float]:
    """La línea principal de cada casa: aquella cuyos dos lados pagan más parecido.

    En el hándicap el otro lado tiene la línea contraria.
    """
    signo = -1 if mercado == "handicap" else 1
    precios = {(c["casa"], c["lado"], c["linea"]): c["cuota"] for c in cuotas if c["mercado"] == mercado}
    mejores: dict[str, tuple[float, float]] = {}
    for (casa, suyo, linea), cuota in precios.items():
        contraria = precios.get((casa, otro, None if linea is None else signo * linea))
        if suyo != lado or linea is None or contraria is None:
            continue
        candidata = (abs(1 / cuota - 1 / contraria), linea)
        mejores[casa] = min(candidata, mejores.get(casa, candidata))
    return [linea for _, linea in mejores.values()]


def _linea(cuotas: list[dict]) -> e.LineaMercado:
    ganador = defaultdict(dict)
    for c in cuotas:
        if c["mercado"] == "ganador":
            ganador[c["casa"]][c["lado"]] = c["cuota"]
    handicaps = _principales(cuotas, "handicap", "local", "visita")
    totales = _principales(cuotas, "total", "mas", "menos")

    def mediana(lado: str) -> float | None:
        valores = [g[lado] for g in ganador.values() if lado in g]
        return median(valores) if valores else None

    return e.LineaMercado(
        # La mediana baja siempre es una línea que alguien publica.
        handicap_local=median_low(handicaps) if handicaps else None,
        total=median_low(totales) if totales else None,
        cuota_local=mediana("local"),
        cuota_visita=mediana("visita"),
        prob_local_sin_margen=consenso([(g.get("local"), g.get("visita")) for g in ganador.values()], minimo=1),
    )


def _perfiles(con, partido: dict) -> e.Perfiles:
    ids = [partido["local_id"], partido["visita_id"]]
    perfiles = {f["equipo_id"]: f for f in con.execute("select * from perfiles_equipo where equipo_id = any(%s)", (ids,))}
    defensa = defaultdict(list)
    for f in con.execute(
        "select equipo_id, posicion, estadistica, concede, indice, puesto from defensa_posicion"
        " where ventana = 'temporada' and equipo_id = any(%s) order by posicion, estadistica",
        (ids,),
    ):
        defensa[f["equipo_id"]].append(e.DefensaPosicion(**f))

    def perfil(lado: str) -> e.PerfilEquipo:
        equipo = partido[f"{lado}_id"]
        # Antes del primer partido de la temporada un equipo aún no tiene perfil.
        datos = perfiles.get(equipo) or {
            "equipo_id": equipo,
            "victorias": 0,
            "derrotas": 0,
            "ofensiva": 0,
            "defensiva": 0,
            "ritmo": 0,
            "puesto_ofensiva": 0,
            "puesto_defensiva": 0,
            "ultimos": [],
        }
        return e.PerfilEquipo(**datos, dias_descanso=partido[f"descanso_{lado}"], defensa=defensa[equipo])

    return e.Perfiles(local=perfil("local"), visita=perfil("visita"))


def _lesiones(con, partido: dict) -> list[e.Lesion]:
    if _estado(partido) == "final":
        return []
    filas = con.execute(
        "with lesionados as ("  # noqa: S608
        f" select {comun.COLUMNAS_JUGADOR}, l.estado, l.motivo, l.actualizado"
        " from lesiones l join jugadores j on j.id = l.jugador_id where j.equipo_id = any(%s))"
        " select le.*, m.minutos_promedio from lesionados le left join lateral ("
        "  select avg(min)::float8 as minutos_promedio from jugador_partidos jp"
        "  where jp.jugador_id = le.jugador_id and jp.min > 0"
        "  and jp.temporada = (select max(temporada) from jugador_partidos)) m on true"
        " order by le.jugador_equipo_id, m.minutos_promedio desc nulls last, le.jugador_id",
        ([partido["local_id"], partido["visita_id"]],),
    )
    return [e.Lesion(**f, jugador=comun.jugador_breve(f)) for f in filas]
