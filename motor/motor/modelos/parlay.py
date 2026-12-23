"""Evalúa un parlay cualquiera con las proyecciones publicadas."""

import json
from functools import lru_cache

import numpy as np

from motor.config import ESTADISTICAS, MODELOS
from motor.modelos import correlacion
from motor.modelos.jugadas import probabilidad


@lru_cache(maxsize=2)
def _leer(version: str) -> dict:
    return json.loads((MODELOS / version / "ajustes.json").read_text())["correlacion"]


def correlaciones(con) -> dict:
    return _leer(version_activa(con))


def version_activa(con) -> str:
    fila = con.execute("select version from modelos where activo").fetchone()
    if fila is None:
        raise LookupError("No hay modelo activo")
    return fila["version"]


def _preparar(pata: dict, props: dict, partidos: dict) -> dict:
    partido = partidos.get(pata["partido_id"])
    if partido is None:
        raise LookupError("Partido sin proyección")
    comun = {**pata, "local_id": partido["local_id"], "signo": 1 if pata["lado"] in ("mas", "local") else -1}
    if pata["mercado"] not in ESTADISTICAS:
        prob = probabilidad(pata["mercado"], pata["lado"], pata["linea"], partido=partido)
        return comun | {"prob": prob, "equipo_id": None, "jugador_id": None}
    prop = props.get((pata["partido_id"], pata["jugador_id"], pata["mercado"]))
    if prop is None:
        raise LookupError("Jugador sin proyección")
    prob = probabilidad(pata["mercado"], pata["lado"], pata["linea"], pmf=prop["pmf"])
    return comun | {"prob": prob, "equipo_id": prop["equipo_id"]}


def evaluar(con, patas: list[dict]) -> dict:
    jugadas = {(p["partido_id"], p["jugador_id"], p["mercado"]) for p in patas}
    if not patas or len(jugadas) != len(patas):
        raise ValueError("Hay dos patas sobre la misma jugada")
    ids = list({p["partido_id"] for p in patas})
    partidos = {
        f["partido_id"]: f
        for f in con.execute(
            "select pp.partido_id, pp.sigma_margen, pp.sigma_total, coalesce(pp.margen_final, pp.margen) as margen,"
            " coalesce(pp.total_final, pp.total) as total, coalesce(pp.prob_local_final, pp.prob_local) as prob_local,"
            " p.local_id from proyecciones_partido pp join partidos p on p.id = pp.partido_id"
            " where pp.partido_id = any(%s)",
            (ids,),
        )
    }
    props = {
        (f["partido_id"], f["jugador_id"], f["estadistica"]): f
        for f in con.execute(
            "select partido_id, jugador_id, estadistica, equipo_id, pmf from proyecciones"
            " where partido_id = any(%s) and jugador_id = any(%s)",
            (ids, [p["jugador_id"] for p in patas if p["jugador_id"] is not None]),
        )
    }
    listas = [_preparar(p, props, partidos) for p in patas]
    return resumen(listas, correlaciones(con))


def resumen(listas: list[dict], tabla: dict) -> dict:
    conjunta = correlacion.conjunta(tabla, listas)
    independiente = float(np.prod([p["prob"] for p in listas]))
    return {
        "patas": [{"prob": p["prob"]} for p in listas],
        "probConjunta": conjunta,
        "probIndependiente": independiente,
        "correlacion": conjunta / independiente - 1,
    }
