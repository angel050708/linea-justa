"""Picks y parlays."""

from collections import Counter, defaultdict
from datetime import UTC, date, datetime

from pydantic import TypeAdapter, ValidationError

from motor.api import comun
from motor.api import esquemas as e
from motor.cuentas.planes import limites
from motor.cuentas.sesiones import Persona

_TRAMOS = TypeAdapter(list[e.TramoRiesgo])

_COLUMNAS = (
    "pk.id, pk.partido_id, p.inicio, v.abrev || ' @ ' || l.abrev as enfrentamiento, pk.equipo_id,"
    " pk.mercado, pk.lado, pk.linea, pk.tipo, pk.prob_modelo, pk.prob_mercado, pk.prob_final, pk.cuota,"
    " pk.casa, pk.cuota_justa, pk.cuota_minima, pk.ev, pk.fraccion_banca, pk.confianza, pk.razones,"
    " pk.resultado, pk.valor_real, pk.clv, " + comun.COLUMNAS_JUGADOR
)
_UNIONES = (
    " join partidos p on p.id = pk.partido_id"
    " join equipos l on l.id = p.local_id join equipos v on v.id = p.visita_id"
    " left join jugadores j on j.id = pk.jugador_id"
)
_ORDEN = f" order by {comun.EMPEZADO}, pk.ev desc nulls last, pk.confianza desc, pk.prob_final desc, pk.id"


def _pick(fila: dict) -> e.Pick:
    jugador = comun.jugador_breve(fila) if fila["jugador_id"] is not None else None
    return e.Pick(**fila, jugador=jugador)


def _vigentes(con, condicion: str, valor) -> list[e.Pick]:
    consulta = f"select {_COLUMNAS} from picks pk{_UNIONES} where pk.vigente and {condicion}{_ORDEN}"  # noqa: S608
    return [_pick(f) for f in con.execute(consulta, (valor,))]


def _del_plan(picks: list[e.Pick], quien: Persona) -> list[e.Pick]:
    """En gratis: los de mejor EV de cada tipo, hayan empezado o no, para que no se vayan destapando."""
    cupos = limites(quien.plan).picks
    if cupos is None:
        return picks
    quedan, elegidos = dict(cupos), set()
    for p in sorted(picks, key=lambda p: (p.ev is None, -(p.ev or 0), -p.confianza, -p.prob_final, p.id)):
        if quedan.get(p.tipo, 0) > 0:
            quedan[p.tipo] -= 1
            elegidos.add(p.id)
    # Lo que ya se liquidó es de todos: los aciertos y las pérdidas son públicos.
    return [p for p in picks if p.id in elegidos or p.resultado != "pendiente"]


def de_partido(con, partido_id: int, quien: Persona) -> list[e.Pick]:
    if limites(quien.plan).picks is None:
        return _vigentes(con, "pk.partido_id = %s", partido_id)
    # El cupo gratis es del día entero, no de cada partido.
    fecha = con.execute("select fecha from partidos where id = %s", (partido_id,)).fetchone()["fecha"]
    return [p for p in _del_plan(_vigentes(con, "pk.fecha = %s", fecha), quien) if p.partido_id == partido_id]


def _tramos(con) -> list[e.TramoRiesgo]:
    fila = con.execute("select datos->'tramos' as tramos from contra_mercado").fetchone()
    try:
        return _TRAMOS.validate_python(fila["tramos"] if fila and fila["tramos"] else [])
    except ValidationError:
        return []


def del_dia(con, fecha: date | None, quien: Persona) -> e.PicksDia:
    fecha = fecha or comun.fecha_por_defecto(con)
    todos = _vigentes(con, "pk.fecha = %s", fecha)
    visibles = _del_plan(todos, quien)
    ocultos = Counter(p.tipo for p in todos) - Counter(p.tipo for p in visibles)
    return e.PicksDia(fecha=fecha, picks=visibles, bloqueados=e.Bloqueados(**ocultos), tramos=_tramos(con))


def _parlays_del_plan(parlays: list[dict], quien: Persona) -> list[dict]:
    cuota = limites(quien.plan).parlay_cuota
    if cuota is None:
        return parlays
    propios = [p for p in parlays if p["cuota_objetivo"] == cuota]
    gratis = {p["id"] for p in sorted(propios, key=lambda p: (p["ev"] is None, -(p["ev"] or 0), p["id"]))[:1]}
    # Un parlay pierde con la primera que falla: se abre a todos cuando ya no queda ninguna de sus jugadas por decidir.
    return [p for p in parlays if p["id"] in gratis or p["cerrado"]]


def parlays_del_dia(con, fecha: date | None, quien: Persona) -> e.ParlaysDia:
    fecha = fecha or comun.fecha_por_defecto(con)
    todos = con.execute(
        "select id, perfil, nombre, prob_conjunta, prob_independiente, cuota_justa, cuota_minima, cuota,"
        " ev, resultado, cuota_objetivo, casa,"
        " resultado <> 'pendiente' and not exists(select 1 from parlay_patas pp join picks pk on pk.id = pp.pick_id"
        "   where pp.parlay_id = parlays.id and pk.resultado = 'pendiente') as cerrado from parlays"
        " where fecha = %s and vigente order by prob_conjunta desc, id",
        (fecha,),
    ).fetchall()
    parlays = _parlays_del_plan(todos, quien)
    patas, casas = defaultdict(list), {p["id"]: p["casa"] for p in parlays}
    consulta = (
        f"select pp.parlay_id, pp.cuota as cuota_pata, {_COLUMNAS} from parlay_patas pp join picks pk on pk.id = pp.pick_id"  # noqa: S608
        f"{_UNIONES} where pp.parlay_id = any(%s) order by pp.parlay_id, pp.orden"
    )
    for fila in con.execute(consulta, ([p["id"] for p in parlays],)):
        # Dentro del parlay la pata muestra su propio precio, no el del pick suelto.
        suelta = _pick(fila)
        patas[fila["parlay_id"]].append(
            suelta.model_copy(update={"cuota": fila["cuota_pata"] or suelta.cuota, "casa": casas[fila["parlay_id"]] or suelta.casa})
        )
    ahora = datetime.now(UTC)
    armados = [e.Parlay(**{k: v for k, v in p.items() if k != "cerrado"}, patas=patas[p["id"]]) for p in parlays]
    armados.sort(key=lambda p: any(pata.inicio <= ahora for pata in p.patas))
    return e.ParlaysDia(fecha=fecha, parlays=armados, bloqueados=len(todos) - len(parlays))
