"""Probabilidades durante el partido: lo que ya pasó más lo que falta."""

import math

import numpy as np
from scipy.stats import nbinom, norm

from motor.config import COMBINADAS, ESTADISTICAS
from motor.modelos import correlacion

REGULAR, PRORROGA = 48.0, 5.0
PARTE_MAXIMA = 0.92  # nadie juega casi todo el tiempo que queda
# Medidos con 108 partidos de diciembre de 2026, reconstruidos jugada a jugada: con la racha a peso completo decía
# 10 % y pasaba 29 %. Así dice 13 % y pasa 13 %, dice 89 % y pasa 88 % (al medio tiempo).
PESO_HOY, AMPLITUD = 0.3, 0.4


def restante(periodo: int, reloj: str, estado: str) -> float:
    """Minutos de juego que faltan. En el descanso ya se jugó la mitad aunque el reloj diga 0:00."""
    if estado == "final":
        return 0.0
    if estado == "programado" or periodo <= 0:
        return REGULAR
    try:
        minutos, segundos = reloj.split(":")
        queda = int(minutos) + float(segundos) / 60
    except ValueError:
        queda = 0.0
    return queda + max(0, 4 - periodo) * 12.0


def _jugados(periodo: int, falta: float) -> float:
    return max(REGULAR + max(0, periodo - 4) * PRORROGA - falta, 0.0)


def minutos_por_jugar(proyectados: float, lleva: float, periodo: int, falta: float, faltas: int, ventaja: float) -> float:
    """Parte del tiempo restante que estará en cancha: su rol previsto, corregido por lo que ya jugó hoy."""
    jugados = _jugados(periodo, falta)
    parte = (proyectados + lleva) / (REGULAR + jugados) if jugados else proyectados / REGULAR
    if faltas >= 5 and falta > 6:
        parte *= 0.75
    if abs(ventaja) >= 20 and falta <= 12 and proyectados >= 24:  # partido resuelto: descansan los titulares
        parte *= 0.45
    return min(parte, PARTE_MAXIMA) * falta


def resto(pmf, proyectados: float, lleva: float, minutos: float, por_jugar: float, jugado: float = REGULAR) -> tuple[float, float]:
    """(media, forma) de lo que le falta por sumar. Gamma-Poisson: lo previsto se corrige con el ritmo de hoy."""
    pmf = np.asarray(pmf, float)
    k = np.arange(len(pmf))
    media = max(float(pmf @ k), 0.02)
    varianza = max(float(pmf @ k**2) - media**2, media * 1.02)
    forma = media**2 / (varianza - media)
    ritmo = (forma + PESO_HOY * lleva) / (forma * max(proyectados, 1.0) / media + PESO_HOY * minutos)
    # Al empezar vale la distribución previa; la duda extra entra durante el primer cuarto.
    amplitud = 1 - (1 - AMPLITUD) * min(jugado / 12, 1.0)
    return ritmo * por_jugar, amplitud * (forma + PESO_HOY * lleva)


def prob_mas(linea: float, lleva: float, media: float, forma: float) -> float:
    """P(terminar por encima de la línea). En línea entera el empate se devuelve."""
    if lleva > linea:
        return 1.0
    if media <= 1e-9:
        return 0.0 if lleva < linea else 0.5
    p = forma / (forma + media)
    falta = linea - lleva
    arriba = float(nbinom.sf(math.floor(falta), forma, p))
    if falta != int(falta):
        return arriba
    abajo = float(nbinom.cdf(int(falta) - 1, forma, p))
    return arriba / max(arriba + abajo, 1e-12)


def prob_partido(mercado: str, lado: str, linea: float | None, vivo: dict, base: dict, falta: float) -> float:
    """`base`: margen, total y sus desviaciones antes de empezar."""
    diferencia, suma = vivo["puntos_local"] - vivo["puntos_visita"], vivo["puntos_local"] + vivo["puntos_visita"]
    parte = min(falta / REGULAR, 1.0)
    if mercado == "total":
        jugado = 1 - parte
        # El ritmo de hoy cuenta más mientras más se ha jugado.
        previsto = base["total"] * parte
        if jugado > 0.05:
            previsto = parte * (0.65 * base["total"] + 0.35 * suma / jugado) if jugado < 1 else 0.0
        media, sigma, umbral = suma + previsto, base["sigma_total"] * math.sqrt(parte), linea
    else:
        media, sigma = diferencia + base["margen"] * parte, base["sigma_margen"] * math.sqrt(parte)
        umbral = 0.0 if mercado == "ganador" else (-linea if lado == "local" else linea)
    if sigma < 1e-6:
        positiva = 1.0 if media > umbral else 0.0 if media < umbral else 0.5
    else:
        positiva = float(norm.sf((umbral - media) / sigma))
    return positiva if lado in ("mas", "local") else 1 - positiva


def valor_actual(jugada: dict, vivo: dict, jugador: dict | None) -> float | None:
    if jugada["mercado"] in ESTADISTICAS:
        if jugador is None:
            return None
        return float(sum(jugador[c] for c in COMBINADAS.get(jugada["mercado"], (jugada["mercado"],))))
    if jugada["mercado"] == "total":
        return float(vivo["puntos_local"] + vivo["puntos_visita"])
    margen = vivo["puntos_local"] - vivo["puntos_visita"]
    return float(margen if jugada["lado"] == "local" else -margen)


def proyectar(prop: dict, lleva: float, jugador: dict, vivo: dict, falta: float) -> tuple[float, float]:
    ventaja = vivo["puntos_local"] - vivo["puntos_visita"]
    quedan = minutos_por_jugar(prop["minutos"], jugador["min"], vivo["periodo"], falta, jugador["faltas"], ventaja)
    return resto(prop["pmf"], prop["minutos"], lleva, jugador["min"], quedan, _jugados(vivo["periodo"], falta))


def prob_jugada(jugada: dict, vivo: dict, jugador: dict | None, prop: dict | None, base: dict | None) -> float | None:
    falta = restante(vivo["periodo"], vivo["reloj"], vivo["estado"])
    if jugada["mercado"] not in ESTADISTICAS:
        return None if base is None else prob_partido(jugada["mercado"], jugada["lado"], jugada["linea"], vivo, base, falta)
    if jugador is None or prop is None:
        return None
    lleva = valor_actual(jugada, vivo, jugador)
    media, forma = proyectar(prop, lleva, jugador, vivo, falta)
    mas = prob_mas(jugada["linea"], lleva, media, forma)
    return mas if jugada["lado"] == "mas" else 1 - mas


def prob_boletas(con, boletas: list[dict]) -> dict[int, dict]:
    """{boleta: {"prob", "jugadas": [{"actual", "prob"}]}}. Sin datos en vivo, la jugada sigue con su probabilidad inicial."""
    from motor.modelos.parlay import correlaciones

    todas = [j for b in boletas for j in b["jugadas"]]
    ids = list({j["partido_id"] for j in todas})
    vivos = {
        f["partido_id"]: f
        for f in con.execute(
            "select v.*, p.local_id from vivo_partidos v join partidos p on p.id = v.partido_id where v.partido_id = any(%s)",
            (ids,),
        )
    }
    jugadores = {
        (f["partido_id"], f["jugador_id"]): f
        for f in con.execute("select * from vivo_jugadores where partido_id = any(%s)", (ids,))
    }
    props = {
        (f["partido_id"], f["jugador_id"], f["estadistica"]): f
        for f in con.execute(
            "select partido_id, jugador_id, estadistica, minutos, pmf from proyecciones where partido_id = any(%s)", (ids,)
        )
    }
    bases = {f["partido_id"]: f for f in con.execute(
        "select x.partido_id, coalesce(margen_final, margen) as margen, coalesce(total_final, total) as total, sigma_margen,"
        " sigma_total, p.local_id from proyecciones_partido x join partidos p on p.id = x.partido_id"
        " where x.partido_id = any(%s)", (ids,))}  # fmt: skip
    tabla, salida = correlaciones(con), {}
    for b in boletas:
        patas, detalle = [], []
        for j in b["jugadas"]:
            vivo = vivos.get(j["partido_id"])
            quien = jugadores.get((j["partido_id"], j["jugador_id"]))
            empezo = vivo is not None and vivo["estado"] != "programado"
            prob = prob_jugada(j, vivo, quien, props.get((j["partido_id"], j["jugador_id"], j["mercado"])),
                               bases.get(j["partido_id"])) if empezo else None  # fmt: skip
            detalle.append({"actual": valor_actual(j, vivo, quien) if empezo else None, "prob": prob})
            if j.get("resultado") == "nula":
                continue  # Se devolvió: ya no decide nada.
            base = bases.get(j["partido_id"]) or {}
            patas.append({**j, "prob": float(np.clip(j["prob_inicial"] if prob is None else prob, 0, 1)),
                          "signo": 1 if j["lado"] in ("mas", "local") else -1, "local_id": base.get("local_id")})  # fmt: skip
        salida[b["id"]] = {"prob": _conjunta(tabla, patas), "jugadas": detalle}
    return salida


def _conjunta(tabla: dict, patas: list[dict]) -> float:
    """Lo ya decidido sale de la cuenta: ni una jugada ganada ni una perdida tienen correlación."""
    if any(p["prob"] <= 1e-6 for p in patas):
        return 0.0
    abiertas = [p for p in patas if p["prob"] < 1 - 1e-6]
    return correlacion.conjunta(tabla, abiertas) if abiertas else 1.0
