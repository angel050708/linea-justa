"""Elige las jugadas del día a partir de las cuotas.

Valor: una casa paga más que el precio justo del mercado.
Referencia: nadie lo paga todavía; sirve si tu casa llega a la cuota mínima.
"""

from collections import defaultdict

from motor.config import ESTADISTICAS

EV_VALOR = 0.02
EV_SOSPECHOSO = 0.25  # Más que esto suele ser un precio viejo o un error, no un regalo.
PROB_VALOR = (0.08, 0.92)
DISPONIBLE_MINIMO = 20.0  # dólares: menos no es una oferta real
PROB_REFERENCIA = (0.42, 0.70)
INCLINACION = 0.03  # cuánto más que el mercado tiene que ver el modelo
MAX_VALOR, MAX_REFERENCIA, MAX_POR_PARTIDO = 15, 10, 3
CUOTA_ARRIESGADA = (3.0, 15.0)  # desde aquí la jugada sale pocas veces, valga o no la pena
PEOR_EV_ARRIESGADO, MAX_ARRIESGADAS = -0.08, 10
CASAS = {"kalshi": "Kalshi", "polymarket": "Polymarket", "draftkings": "DraftKings", "yahoo": "Yahoo"}


def nombre_casa(casa: str) -> str:
    return CASAS.get(casa, casa.replace("_", " ").title())


def _pct(p: float) -> str:
    return f"{100 * p:.0f} %"


def _razones_modelo(linea: dict, proyeccion: dict | None) -> list[str]:
    if proyeccion is None:
        return []
    razones = [
        f"Promedia {proyeccion['promedio_temporada']:.1f} en la temporada y {proyeccion['promedio_10']:.1f} en sus últimos 10"
    ]
    empuja = 1 if linea["lado"] == "mas" else -1
    fuertes = sorted(
        (f for f in proyeccion["factores"] if f["clave"] != "contexto" and empuja * (f["efecto"] - 1) >= 0.015),
        key=lambda f: -abs(f["efecto"] - 1),
    )
    razones += [f["texto"] for f in fuertes[:2]]
    if proyeccion["estado_jugador"] != "disponible":
        razones.append(f"Aparece como {proyeccion['estado_jugador']} en el reporte: confirma que juega")
    return razones


def _movimiento(linea: dict) -> list[str]:
    m = linea["movimiento"]
    if m is None or abs(m) < 0.02:
        return []
    return [f"El mercado se movió {'hacia' if m > 0 else 'en contra de'} esta jugada: {100 * abs(m):.0f} puntos"]


def _pick(linea: dict, tipo: str, razones: list[str], confianza: int) -> dict:
    con_precio = tipo != "referencia"
    return {
        **{c: linea[c] for c in ("partido_id", "jugador_id", "equipo_id", "fecha", "mercado", "lado", "linea")},
        **{c: linea[c] for c in ("prob_modelo", "prob_mercado", "prob_final", "cuota_minima")},
        "tipo": tipo, "cuota_justa": 1 / linea["prob_final"], "cuota": linea["mejor_cuota"] if con_precio else None,
        "casa": linea["mejor_casa"] if con_precio else None, "ev": linea["ev"] if con_precio else None,
        "fraccion_banca": linea["fraccion_banca"] if con_precio else None, "confianza": confianza, "razones": razones,
    }  # fmt: skip


def _sirve(linea: dict, proyeccion: dict | None) -> bool:
    if linea["mercado"] not in ESTADISTICAS:
        return True
    return proyeccion is not None and proyeccion["estado_jugador"] in ("disponible", "probable")


def _llave(linea: dict) -> tuple:
    return linea["partido_id"], linea["jugador_id"], linea["mercado"]


def de_valor(lineas: list[dict], props: dict[tuple, dict]) -> list[dict]:
    candidatos = [
        x for x in lineas
        if EV_VALOR <= x["ev"] <= EV_SOSPECHOSO
        and x["mejor_cuota"] < CUOTA_ARRIESGADA[0] and PROB_VALOR[0] <= x["prob_final"] <= PROB_VALOR[1]
        and (x["disponible"] is None or x["disponible"] >= DISPONIBLE_MINIMO) and _sirve(x, props.get(_llave(x)))
    ]  # fmt: skip
    salida = []
    for x in _una_por_tema(sorted(candidatos, key=lambda x: -x["ev"]))[:MAX_VALOR]:
        razones = [
            f"{nombre_casa(x['mejor_casa'])} paga {x['mejor_cuota']:.2f}; el precio justo es {1 / x['prob_final']:.2f}",
            f"El mercado le da {_pct(x['prob_mercado'])} y el modelo {_pct(x['prob_modelo'])}",
            *_movimiento(x), *_razones_modelo(x, props.get(_llave(x))),
        ]  # fmt: skip
        confianza = 1 + (x["casas"] >= 2) + (x["ev"] >= 0.04 and x["prob_modelo"] >= x["prob_mercado"])
        salida.append(_pick(x, "valor", razones, confianza))
    return salida


def de_riesgo(lineas: list[dict], props: dict[tuple, dict]) -> list[dict]:
    """Pagan 3 o más. Se eligen las de menor desventaja, no las más jugosas, y sin sugerir cuánto apostar."""
    candidatos = [
        x for x in lineas
        if CUOTA_ARRIESGADA[0] <= x["mejor_cuota"] <= CUOTA_ARRIESGADA[1] and PEOR_EV_ARRIESGADO <= x["ev"] <= EV_SOSPECHOSO
        and (x["disponible"] is None or x["disponible"] >= DISPONIBLE_MINIMO) and _sirve(x, props.get(_llave(x)))
    ]  # fmt: skip
    salida, por_partido = [], defaultdict(int)
    for x in _una_por_tema(sorted(candidatos, key=lambda x: -x["ev"])):
        if por_partido[x["partido_id"]] >= MAX_POR_PARTIDO + 1:
            continue
        por_partido[x["partido_id"]] += 1
        razones = [
            f"Sale unas {100 * x['prob_final']:.0f} de cada 100 veces: lo normal es perderla",
            f"{nombre_casa(x['mejor_casa'])} paga {x['mejor_cuota']:.2f}; el precio justo es {1 / x['prob_final']:.2f}",
            *_movimiento(x), *_razones_modelo(x, props.get(_llave(x))),
        ]  # fmt: skip
        salida.append({**_pick(x, "arriesgado", razones, 1), "fraccion_banca": None})
    return salida[:MAX_ARRIESGADAS]


def de_referencia(lineas: list[dict], props: dict[tuple, dict], ocupados: set[tuple]) -> list[dict]:
    """Donde el modelo ve algo más que el mercado. No es ventaja demostrada: por eso exige la cuota mínima."""
    candidatos = [
        x for x in lineas
        if PROB_REFERENCIA[0] <= x["prob_final"] <= PROB_REFERENCIA[1] and x["ev"] < EV_VALOR
        and x["prob_modelo"] - x["prob_mercado"] >= INCLINACION and tema(x) not in ocupados
        and x["mercado"] in ESTADISTICAS and _sirve(x, props.get(_llave(x)))
    ]  # fmt: skip
    elegidos, por_partido = [], defaultdict(int)
    # Cerca del precio justo y con el modelo a favor: es donde una casa blanda puede pagar de más.
    for x in _una_por_tema(sorted(candidatos, key=lambda x: -x["ev"])):
        if por_partido[x["partido_id"]] >= MAX_POR_PARTIDO:
            continue
        por_partido[x["partido_id"]] += 1
        razones = [
            f"Hoy lo que más pagan es {x['mejor_cuota']:.2f} en {nombre_casa(x['mejor_casa'])}: todavía no alcanza",
            f"El mercado le da {_pct(x['prob_mercado'])} y el modelo {_pct(x['prob_modelo'])}",
            *_movimiento(x), *_razones_modelo(x, props.get(_llave(x))),
        ]  # fmt: skip
        elegidos.append(_pick(x, "referencia", razones, 1 + (x["casas"] >= 2)))
    return elegidos[:MAX_REFERENCIA]


def tema(x: dict) -> tuple:
    """Un jugador, o un tipo de mercado del partido: no se repite la misma idea en varias líneas."""
    return x["partido_id"], x["jugador_id"] or ("total" if x["mercado"] == "total" else "resultado")


def _una_por_tema(lineas: list[dict]) -> list[dict]:
    vistos, salida = set(), []
    for x in lineas:
        if tema(x) not in vistos:
            vistos.add(tema(x))
            salida.append(x)
    return salida


def elegir(lineas: list[dict], props: dict[tuple, dict]) -> list[dict]:
    valor = de_valor(lineas, props)
    return [*valor, *de_referencia(lineas, props, {tema(p) for p in valor}), *de_riesgo(lineas, props)]
