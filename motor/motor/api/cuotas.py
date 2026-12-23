"""Líneas con precio real: lo que paga cada casa y lo que opina el modelo."""

from collections import defaultdict
from datetime import date

from pydantic import Field

from motor.api import comun
from motor.api import esquemas as e
from motor.cuentas.planes import limites
from motor.cuentas.sesiones import Persona
from motor.mercado import margen

_CASAS = {
    "kalshi": ("Kalshi", "bolsa"), "polymarket": ("Polymarket", "bolsa"),
    "draftkings": ("DraftKings", "casa"), "yahoo": ("Yahoo", "casa"),
}  # fmt: skip
_POR_JUGAR = "p.estado = 'programado' and p.inicio > now()"
_MISMA_JUGADA = (
    "cv.partido_id = lm.partido_id and cv.jugador_id is not distinct from lm.jugador_id"
    " and cv.mercado = lm.mercado and cv.lado = lm.lado and cv.linea is not distinct from lm.linea"
)


class Filtro(e.Entrada):
    fecha: date | None = None
    partido_id: e.Id | None = None
    jugador_id: e.Id | None = None
    mercado: e.Mercado | None = None
    casa: str | None = Field(None, min_length=1, max_length=40)
    cuota_min: float | None = Field(None, ge=1, le=1_000_000)
    cuota_max: float | None = Field(None, ge=1, le=1_000_000)
    ev_min: float | None = Field(None, ge=-1, le=1000)
    orden: e.Orden = "ev"
    limite: int = Field(100, ge=1, le=200)
    desde: int = Field(0, ge=0, le=100_000)


def casa(id_: str, lineas: int) -> e.Casa:
    nombre, tipo = _CASAS.get(id_, (id_.replace("_", " ").replace("-", " ").title(), "casa"))
    return e.Casa(id=id_, nombre=nombre, tipo=tipo, lineas=lineas)


def _condiciones(filtro: Filtro, fecha: date | None) -> tuple[str, list]:
    """Todo el SQL es fijo; los valores viajan como parámetros. Sin fecha: todo lo que falta por jugar."""
    precio, ev = _precio_y_ev(filtro)
    condiciones, parametros = [_POR_JUGAR], []
    for condicion, valor in (
        ("lm.fecha = %s", fecha),
        ("lm.partido_id = %s", filtro.partido_id),
        ("lm.jugador_id = %s", filtro.jugador_id),
        ("lm.mercado = %s", filtro.mercado),
        (f"{ev} >= %s::real", filtro.ev_min),
        (f"{precio} >= %s::real", filtro.cuota_min),
        (f"{precio} <= %s::real", filtro.cuota_max),
    ):
        if valor is not None:
            condiciones.append(condicion)
            parametros.append(valor)
    return " and ".join(condiciones), parametros


def _precio_y_ev(filtro: Filtro) -> tuple[str, str]:
    """Con una casa elegida, todo se mide con lo que paga esa casa."""
    if filtro.casa is None:
        return "lm.mejor_cuota", "lm.ev"
    return "cv.cuota", "(lm.prob_final * cv.cuota - 1)::real"


def _precios(con, ids: list[int], casa_id: str | None) -> dict[int, list[e.PrecioCasa]]:
    filas = con.execute(
        "select lm.id, cv.casa, cv.cuota, cv.apertura, cv.disponible, cv.vista as actualizada"  # noqa: S608
        f" from lineas_mercado lm join cuotas_vigentes cv on {_MISMA_JUGADA}"
        " where lm.id = any(%s) and (%s::text is null or cv.casa = %s) order by lm.id, cv.cuota desc, cv.casa",
        (ids, casa_id, casa_id),
    )
    precios = defaultdict(list)
    for f in filas:
        precios[f["id"]].append(e.PrecioCasa(**f))
    return precios


def _casas(con, fecha: date) -> list[e.Casa]:
    filas = con.execute(
        "select cv.casa, count(distinct lm.id)::int as lineas"  # noqa: S608
        f" from lineas_mercado lm join partidos p on p.id = lm.partido_id join cuotas_vigentes cv on {_MISMA_JUGADA}"
        f" where lm.fecha = %s and {_POR_JUGAR} group by cv.casa order by lineas desc, cv.casa",
        (fecha,),
    )
    return [casa(f["casa"], f["lineas"]) for f in filas]


def _muestra(con, cuantas: int) -> list[int]:
    """Las líneas que ve el plan gratis: las mismas todo el día y con cualquier filtro, así no se van destapando."""
    filas = con.execute(
        "select id from (select id, row_number() over (partition by fecha order by prob_final desc, id) as puesto"
        " from lineas_mercado where fecha >= current_date - 2) x where puesto <= %s",
        (cuantas,),
    )
    return [f["id"] for f in filas]


def _bloqueadas(con, filtro: Filtro, fecha: date | None, muestra: list[int]) -> int:
    """Solo se cuenta por fecha, partido, jugador y mercado: contar con filtros de precio delataría lo oculto."""
    amplio = filtro.model_copy(update={"casa": None, "cuota_min": None, "cuota_max": None, "ev_min": None})
    donde, parametros = _condiciones(amplio, fecha)
    fila = con.execute(
        "select count(*) filter (where not lm.id = any(%s))::int as n"  # noqa: S608
        f" from lineas_mercado lm join partidos p on p.id = lm.partido_id where {donde}",
        [muestra, *parametros],
    ).fetchone()
    return fila["n"]


def cuotas(con, filtro: Filtro, quien: Persona) -> e.Cuotas:
    plan = limites(quien.plan)
    fecha = filtro.fecha or comun.fecha_con_partidos_por_jugar(con)
    # Al pedir un jugador o un partido sin fecha, importa cuándo juega, no qué día es hoy.
    sin_fecha = filtro.fecha is None and (filtro.jugador_id or filtro.partido_id)
    donde, parametros = _condiciones(filtro, None if sin_fecha else fecha)
    muestra, bloqueadas = None, 0
    if plan.lineas_cuotas is not None:
        muestra = _muestra(con, plan.lineas_cuotas)
        bloqueadas = _bloqueadas(con, filtro, None if sin_fecha else fecha, muestra)
        donde += " and lm.id = any(%s)"
        parametros.append(muestra)
    precio, ev = _precio_y_ev(filtro)
    desde = (
        " from lineas_mercado lm join partidos p on p.id = lm.partido_id"
        " join equipos l on l.id = p.local_id join equipos v on v.id = p.visita_id"
        " left join jugadores j on j.id = lm.jugador_id"
    )
    if filtro.casa is not None:
        desde += f" join cuotas_vigentes cv on {_MISMA_JUGADA} and cv.casa = %s"
        parametros = [filtro.casa, *parametros]
    orden = {"ev": f"{ev} desc", "probabilidad": "lm.prob_final desc", "cuota": f"{precio} desc"}[filtro.orden]
    filas = con.execute(
        "select count(*) over() as total, lm.id, lm.partido_id, p.inicio,"  # noqa: S608
        " v.abrev || ' @ ' || l.abrev as enfrentamiento, lm.equipo_id, lm.mercado, lm.lado, lm.linea,"
        f" lm.prob_modelo, lm.prob_mercado, lm.prob_final, lm.cuota_minima, {ev} as ev, {precio} as precio,"
        f" lm.movimiento, {comun.COLUMNAS_JUGADOR}{desde} where {donde} order by {orden}, lm.id limit %s offset %s",
        [*parametros, filtro.limite, filtro.desde],
    ).fetchall()
    if filas:
        total = filas[0]["total"]
    else:
        total = con.execute(f"select count(*) as n{desde} where {donde}", parametros).fetchone()["n"]  # noqa: S608
    precios = _precios(con, [f["id"] for f in filas], filtro.casa)
    lineas = [
        e.LineaCuota(
            **(f if plan.movimiento else {**f, "movimiento": None}),
            fraccion_banca=margen.kelly(f["prob_final"], f["precio"]),
            jugador=comun.jugador_breve(f) if f["jugador_id"] is not None else None,
            precios=precios.get(f["id"], []),
        )
        for f in filas
    ]
    return e.Cuotas(
        fecha=fecha, actualizada=comun.ultima_captura(con), casas=_casas(con, fecha), total=total, lineas=lineas,
        bloqueadas=bloqueadas,
    )
