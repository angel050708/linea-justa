"""Parlays del día: uno por cada precio objetivo, con las cuotas de una sola casa."""

from motor.mercado.evaluar import Evaluador
from motor.picks import sugerir
from motor.picks.seleccion import nombre_casa

OBJETIVOS = ((2, 3), (3, 4), (5, 5), (10, 6))  # cuota buscada y máximo de patas
BOLSAS = ("kalshi", "polymarket")


def _como_pick(p: dict, ev: Evaluador, casa: str) -> dict:
    r = ev.evaluar(p["partido_id"], p["jugador_id"], p["mercado"], p["lado"], p["linea"], p["cuota"])
    partido = ev.partidos[p["partido_id"]]
    prop = ev.props.get((p["partido_id"], p["jugador_id"], p["mercado"]))
    return {
        **{c: p[c] for c in ("partido_id", "jugador_id", "mercado", "lado", "linea", "cuota")},
        **{c: r[c] for c in ("prob_modelo", "prob_mercado", "prob_final", "cuota_minima", "ev", "fraccion_banca")},
        "fecha": partido["fecha"], "casa": casa, "cuota_justa": 1 / r["prob_final"], "confianza": 1,
        "tipo": "valor" if r["ev"] >= 0 else "referencia",
        "equipo_id": prop["equipo_id"] if prop else {"local": partido["local_id"], "visita": partido["visita_id"]}.get(p["lado"]),
        "razones": [f"{nombre_casa(casa)} paga {p['cuota']:.2f}; el precio justo es {1 / r['prob_final']:.2f}"],
    }  # fmt: skip


def armar(con, ev: Evaluador, tabla: dict) -> list[dict]:
    salida = []
    for fecha in sorted({p["fecha"] for p in ev.partidos.values()}):
        por_casa = {
            casa: [
                x for x in sugerir.evaluar(ev, sugerir.candidatas_de_precios(ev, casa), con_precio_real=True)
                if ev.partidos[x["partido_id"]]["fecha"] == fecha
            ]
            for casa in BOLSAS
        }  # fmt: skip
        for objetivo, patas_max in OBJETIVOS:
            opciones = sugerir.armar(ev, por_casa, objetivo, patas_max, tabla, mismo_partido=False)
            if opciones:
                salida.append(_presentar(opciones[0], objetivo, fecha, ev))
    return salida


def _presentar(o: dict, objetivo: int, fecha, ev: Evaluador) -> dict:
    return {
        "fecha": fecha, "perfil": "por_cuota", "nombre": f"Que pague {objetivo}", "cuota_objetivo": objetivo,
        "prob_conjunta": o["prob_conjunta"], "prob_independiente": o["prob_independiente"], "cuota": o["cuota"],
        "cuota_justa": 1 / o["prob_conjunta"], "cuota_minima": o["cuota_minima"], "ev": o["ev"], "casa": o["casa"],
        "patas": [_como_pick(p, ev, o["casa"]) for p in o["patas"]],
    }  # fmt: skip
