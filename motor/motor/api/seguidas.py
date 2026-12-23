"""Boletas que la persona sigue. Toda consulta filtra por su dueño."""

import logging
import math
from collections import defaultdict
from importlib import import_module

from motor.api import comun
from motor.api import esquemas as e
from motor.api.errores import NoEncontrado
from motor.api.vivo import estado_de
from motor.config import COMBINADAS, ESTADISTICAS
from motor.cuentas import errores
from motor.cuentas.planes import limites
from motor.cuentas.sesiones import Persona

log = logging.getLogger(__name__)

_JUGADAS = (
    "select bj.boleta_id, bj.partido_id, bj.jugador_id, bj.equipo_id, bj.mercado, bj.lado, bj.linea, bj.cuota,"  # noqa: S608
    " bj.prob_inicial, bj.resultado, bj.valor_real, p.inicio, p.estado as estado_partido, p.marcador_local,"
    " p.marcador_visita, v.abrev || ' @ ' || l.abrev as enfrentamiento, vp.estado, vp.periodo, vp.reloj,"
    " vp.puntos_local, vp.puntos_visita, vj.pts, vj.reb, vj.ast, vj.fg3, vj.stl, vj.blk, vj.tov, "
    + comun.COLUMNAS_JUGADOR.replace("j.id as jugador_id, ", "")
    + " from boleta_jugadas bj join partidos p on p.id = bj.partido_id"
    " join equipos l on l.id = p.local_id join equipos v on v.id = p.visita_id"
    " left join jugadores j on j.id = bj.jugador_id"
    " left join vivo_partidos vp on vp.partido_id = bj.partido_id"
    " left join vivo_jugadores vj on vj.partido_id = bj.partido_id and vj.jugador_id = bj.jugador_id"
    " where bj.boleta_id = any(%s) order by bj.boleta_id, bj.orden"
)


def actual(f: dict) -> float | None:
    """Lo que lleva el jugador, el margen del lado elegido o el total del partido."""
    if f["resultado"] != "pendiente" and f["valor_real"] is not None:
        return f["valor_real"]
    if f["mercado"] in ESTADISTICAS:
        partes = COMBINADAS.get(f["mercado"], (f["mercado"],))
        return None if f["pts"] is None else sum(f[c] for c in partes)
    if f["estado"] in (None, "programado"):
        return None
    local, visita = f["puntos_local"], f["puntos_visita"]
    if f["mercado"] == "total":
        return local + visita
    return local - visita if f["lado"] == "local" else visita - local


def _boletas(con, persona: Persona, solo: int | None = None) -> list[dict]:
    boletas = con.execute(
        "select id, nombre, creada, cuota, resultado, prob_inicial from boletas"
        " where usuario_id = %s and (%s::bigint is null or id = %s)"
        " order by resultado <> 'pendiente', creada desc, id desc limit 100",
        (persona.id, solo, solo),
    ).fetchall()
    jugadas = defaultdict(list)
    for f in con.execute(_JUGADAS, ([b["id"] for b in boletas],)):
        jugadas[f["boleta_id"]].append(f)
    return [{**b, "jugadas": jugadas[b["id"]]} for b in boletas]


def _en_vivo(estado_app, boletas: list[dict]) -> dict:
    """Probabilidad de ahora, solo para Pro. Si el motor falla, la lista sale igual."""
    pendientes = [b for b in boletas if b["resultado"] == "pendiente"]
    if not pendientes:
        return {}
    try:
        with estado_app.pool.connection() as con:
            return import_module("motor.modelos.vivo").prob_boletas(con, pendientes)
    except Exception as error:
        log.warning("sin probabilidad en vivo: %s", type(error).__name__)
        return {}


def _jugada(f: dict, ahora: dict) -> e.JugadaSeguida:
    jugador = None
    if f["jugador_id"] is not None:
        jugador = comun.jugador_breve(f)
    valor = ahora.get("actual")
    return e.JugadaSeguida(
        **{
            **f,
            "jugador": jugador,
            "estado": estado_de(f),
            "periodo": f["periodo"] or 0,
            "reloj": f["reloj"] or "",
            "actual": actual(f) if valor is None else valor,
            "prob_ahora": ahora.get("prob"),
        }
    )


def _presentar(boleta: dict, ahora: dict) -> e.Boleta:
    jugadas = ahora.get("jugadas") or []
    # Una jugada que se devuelve sale de la cuenta, y con ella lo que multiplicaba.
    devueltas = math.prod(f["cuota"] for f in boleta["jugadas"] if f["resultado"] == "nula")
    cuota = 1.0 if boleta["resultado"] == "nula" else max(1.0, boleta["cuota"] / devueltas)
    return e.Boleta(
        **{**boleta, "cuota": cuota,
           "jugadas": [_jugada(f, jugadas[i] if i < len(jugadas) else {}) for i, f in enumerate(boleta["jugadas"])]},  # fmt: skip
        prob_ahora=ahora.get("prob"),
    )


def listar(estado_app, persona: Persona) -> e.Seguidas:
    plan = limites(persona.plan)
    with estado_app.cuentas.connection() as con:
        boletas = _boletas(con, persona)
    ahora = _en_vivo(estado_app, boletas) if plan.prob_en_vivo else {}
    maximo = None if persona.plan == "pro" else plan.boletas_abiertas
    return e.Seguidas(boletas=[_presentar(b, ahora.get(b["id"], {})) for b in boletas], maximo=maximo)


def _evaluadas(con, patas: list[e.PataCuota]) -> tuple[list[dict], float]:
    """Cada jugada con su probabilidad y equipo, y la probabilidad conjunta."""
    ids = sorted({p.partido_id for p in patas})
    partidos = {
        f["id"]: f
        for f in con.execute("select id, local_id, visita_id from partidos where id = any(%s) and estado <> 'final'", (ids,))
    }
    if set(ids) - set(partidos):
        raise errores.invalido("partido_no_disponible", "Alguno de esos partidos no existe o ya terminó.")
    evaluador = import_module("motor.mercado.evaluar").Evaluador(con, ids)
    jugadas = []
    try:
        for pata in patas:
            jugada = pata.model_dump()
            r = evaluador.evaluar(**jugada)
            if r is None:
                raise errores.invalido("sin_proyeccion", "No hay proyección para alguna de esas jugadas.")
            equipo = {"local": partidos[pata.partido_id]["local_id"], "visita": partidos[pata.partido_id]["visita_id"]}
            jugada["equipo_id"] = equipo.get(pata.lado)
            if pata.jugador_id is not None:
                jugada["equipo_id"] = con.execute(
                    "select equipo_id from jugadores where id = %s", (pata.jugador_id,)
                ).fetchone()["equipo_id"]
            jugadas.append({**jugada, "prob": r["prob_final"]})
        if len(patas) == 1:
            return jugadas, jugadas[0]["prob"]
        sin_cuota = [{k: v for k, v in p.model_dump().items() if k != "cuota"} for p in patas]
        return jugadas, import_module("motor.modelos.parlay").evaluar(con, sin_cuota)["probConjunta"]
    except ValueError as error:
        raise errores.invalido("jugada_imposible", "Esa combinación de jugadas no es posible.") from error
    except LookupError as error:
        raise errores.invalido("sin_proyeccion", "No hay proyección para alguna de esas jugadas.") from error


def crear(estado_app, persona: Persona, peticion: e.PeticionBoleta) -> e.Boleta:
    with estado_app.pool.connection() as con:
        jugadas, conjunta = _evaluadas(con, peticion.jugadas)
    # Si la persona escribió cuánto le pagan, eso manda sobre la multiplicación.
    cuota = peticion.cuota or math.prod(j["cuota"] for j in jugadas)
    if cuota > 1e9:
        raise errores.invalido("jugada_imposible", "Esa cuota combinada es demasiado alta.")
    with estado_app.cuentas.connection() as con, con.transaction():
        _exigir_espacio(con, persona)
        boleta = con.execute(
            "insert into boletas (usuario_id, nombre, cuota, prob_inicial) values (%s, %s, %s, %s) returning id",
            (persona.id, peticion.nombre or None, cuota, conjunta),
        ).fetchone()["id"]
        with con.cursor() as cursor:
            cursor.executemany(
                "insert into boleta_jugadas (boleta_id, orden, partido_id, jugador_id, equipo_id, mercado, lado, linea,"
                " cuota, prob_inicial) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [
                    (boleta, orden, j["partido_id"], j["jugador_id"], j["equipo_id"], j["mercado"], j["lado"], j["linea"],
                     j["cuota"], j["prob"])
                    for orden, j in enumerate(jugadas, 1)
                ],  # fmt: skip
            )
        (creada,) = _boletas(con, persona, boleta)
    return _presentar(creada, {})


def _exigir_espacio(con, persona: Persona) -> None:
    # El candado sobre la persona evita que dos pedidos a la vez pasen del tope.
    con.execute("select 1 from usuarios where id = %s for update", (persona.id,))
    abiertas = con.execute(
        "select count(*) as n from boletas where usuario_id = %s and resultado = 'pendiente'", (persona.id,)
    ).fetchone()["n"]
    if abiertas < limites(persona.plan).boletas_abiertas:
        return
    if persona.plan == "gratis":
        raise errores.requiere_pro("En el plan gratis puedes seguir hasta 3 jugadas a la vez.")
    raise errores.invalido("limite_boletas", "Llegaste al máximo de jugadas abiertas.")


def borrar(estado_app, persona: Persona, boleta_id: int) -> None:
    with estado_app.cuentas.connection() as con:
        cursor = con.execute("delete from boletas where id = %s and usuario_id = %s", (boleta_id, persona.id))
        if cursor.rowcount == 0:
            raise NoEncontrado()
