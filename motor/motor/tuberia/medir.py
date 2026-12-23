"""El modelo contra precios reales, en partidos de una temporada que no había visto."""

import logging

import numpy as np
import polars as pl
from scipy.stats import norm

from motor.mercado import historico, implicita
from motor.mercado.kalshi import COMISION
from motor.mercado.nombres import clave_jugador
from motor.modelos.distribucion import prob_mas
from motor.modelos.jugador import ModeloJugador
from motor.modelos.partido import ModeloPartido

PROPS = ("pts", "reb", "ast", "fg3", "stl", "blk", "pra")
PARTIDO = ("ganador", "handicap", "total")
DIFERENCIA_MAXIMA = 0.10
UTILES = (0.05, 0.95)
UMBRALES = (0.0, 0.02, 0.05, 0.10)
MINIMO = 300
TRAMOS = ((3, 4), (4, 6), (6, 10), (10, 20))  # cuotas de las jugadas arriesgadas
log = logging.getLogger(__name__)


def _limpias(mercado: str) -> pl.DataFrame:
    media = (pl.col("compra") + pl.col("venta")) / 2
    return historico.leer(mercado).filter(
        (pl.col("venta") - pl.col("compra") <= DIFERENCIA_MAXIMA) & media.is_between(*UTILES) & (pl.col("compra") > 0)
    )


def _de_jugador(mercado: str, modelo: ModeloJugador, filas: pl.DataFrame) -> tuple[pl.DataFrame, np.ndarray]:
    nombres = filas.select("nombre").unique().with_columns(
        pl.col("nombre").map_elements(clave_jugador, return_dtype=pl.String).alias("clave"))  # fmt: skip
    llaves = filas.with_row_index("i").join(nombres, on="nombre").select("i", "partido_id", "clave")
    t = _limpias(mercado).join(llaves, on=["partido_id", "clave"])
    tabla = modelo.pmf(filas, mercado)[t["i"].to_numpy()]
    return t, prob_mas(tabla, t["linea"].to_numpy()) if t.height else np.array([])


def _de_partido(mercado: str, modelo: ModeloPartido, tabla: pl.DataFrame, siglas: dict[int, str]) -> tuple:
    t = _limpias(mercado).join(tabla.select("partido_id", "local_id", "mu_margen", "mu_total"), on="partido_id")
    linea = t["linea"].fill_null(0.0).to_numpy()
    if mercado == "total":
        return t, norm.sf((linea - t["mu_total"].to_numpy()) / modelo.sigma_total)
    de_local = np.array([siglas.get(i) == s for i, s in t.select("local_id", "siglas").iter_rows()])
    margen = np.where(de_local, 1, -1) * t["mu_margen"].to_numpy()
    return t, norm.sf((linea - margen) / modelo.sigma_margen)


def _perdida(p: np.ndarray, gana: np.ndarray) -> float:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return float(-np.where(gana, np.log(p), np.log(1 - p)).mean())


def _comparar(mercado: str, p_modelo: np.ndarray, t: pl.DataFrame) -> dict:
    justo, gana = ((t["compra"] + t["venta"]) / 2).to_numpy(), t["gana"].to_numpy()
    pesos = np.linspace(0, 1, 41)
    perdidas = [_perdida(implicita.mezclar(p_modelo, justo, w), gana) for w in pesos]
    mejor = int(np.argmin(perdidas))
    return {
        "mercado": mercado, "muestras": t.height, "logLossModelo": _perdida(p_modelo, gana),
        "logLossMercado": _perdida(justo, gana), "logLossMezcla": perdidas[mejor], "peso": float(pesos[mejor]),
    }  # fmt: skip


def _apuestas(p: np.ndarray, t: pl.DataFrame) -> pl.DataFrame:
    """EV y resultado de comprar cada lado al precio de venta, con comisión."""
    gana = t["gana"].to_numpy()
    lados = []
    for precio, prob, acierta in ((t["venta"].to_numpy(), p, gana), (1 - t["compra"].to_numpy(), 1 - p, ~gana)):
        costo = precio + COMISION * precio * (1 - precio)
        lados.append(pl.DataFrame({"partido_id": t["partido_id"], "ev": prob / costo - 1, "cuota": 1 / costo, "acierta": acierta,
                                   "ganancia": np.where(acierta, 1 / costo - 1, -1.0)}))  # fmt: skip
    return pl.concat(lados)


def _estrategia(apuestas: pl.DataFrame, minimo: float) -> dict | None:
    x = apuestas.filter(pl.col("ev") > minimo)
    if x.height < 30:
        return None
    roi = x["ganancia"].mean()
    # Las apuestas de un mismo partido se mueven juntas: el error se calcula por partido.
    por_partido = x.group_by("partido_id").agg((pl.col("ganancia") - roi).sum().alias("s"))["s"].to_numpy()
    return {"evMinimo": minimo, "apuestas": x.height, "aciertos": int(x["acierta"].sum()), "roi": float(roi),
            "unidades": float(x["ganancia"].sum()), "error": float(np.sqrt((por_partido**2).sum()) / x.height)}  # fmt: skip


def _tramos(apuestas: pl.DataFrame) -> list[dict]:
    """Qué pasó con todo lo que pagaba eso, lo recomendara alguien o no."""
    salida = []
    for desde, hasta in TRAMOS:
        x = apuestas.filter((pl.col("cuota") >= desde) & (pl.col("cuota") < hasta))
        if x.height >= MINIMO:
            salida.append({"desde": desde, "hasta": hasta, "jugadas": x.height, "salieron": int(x["acierta"].sum()),
                           "roi": float(x["ganancia"].mean())})  # fmt: skip
    return salida


def medir(modelo: ModeloJugador, filas: pl.DataFrame, partido: ModeloPartido, tabla: pl.DataFrame,
          siglas: dict[int, str]) -> dict | None:  # fmt: skip
    """`modelo` y `partido` se entrenaron sin la temporada de `filas` y `tabla`."""
    por_mercado, solo_modelo, jugados = [], [], set()
    for mercado in (*PROPS, *PARTIDO):
        t, p = (_de_jugador(mercado, modelo, filas) if mercado in PROPS
                else _de_partido(mercado, partido, tabla, siglas))  # fmt: skip
        if t.height < MINIMO:
            continue
        por_mercado.append(_comparar(mercado, p, t))
        solo_modelo.append(_apuestas(p, t))
        jugados |= set(t["partido_id"])
    if not por_mercado:
        return None
    fechas = filas.filter(pl.col("partido_id").is_in(list(jugados)))["fecha"]
    estrategia = [e for u in UMBRALES if (e := _estrategia(pl.concat(solo_modelo), u))]
    return {
        "desde": str(fechas.min()), "hasta": str(fechas.max()), "partidos": len(jugados),
        "mercados": sum(m["muestras"] for m in por_mercado), "porMercado": por_mercado, "estrategia": estrategia,
        "tramos": _tramos(pl.concat(solo_modelo[: len([m for m in por_mercado if m["mercado"] in PROPS])])),
    }  # fmt: skip
