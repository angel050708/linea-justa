"""Precios de Kalshi una hora antes de cada partido ya jugado. Se baja una vez y luego solo lo nuevo."""

import logging
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import httpx
import polars as pl

from motor.config import DATOS
from motor.mercado import kalshi
from motor.mercado.nombres import clave_jugador

CARPETA = DATOS / "kalshi"
ANTES = 3600  # segundos antes del inicio
ESQUEMA = {
    "ticker": pl.String, "partido_id": pl.Int64, "clave": pl.String, "siglas": pl.String, "linea": pl.Float64,
    "gana": pl.Boolean, "compra": pl.Float64, "venta": pl.Float64,
}  # fmt: skip
log = logging.getLogger(__name__)


def leer(mercado: str) -> pl.DataFrame:
    archivo = CARPETA / f"{mercado}.parquet"
    return pl.read_parquet(archivo) if archivo.exists() else pl.DataFrame(schema=ESQUEMA)


def _guardar(mercado: str, tabla: pl.DataFrame) -> None:
    CARPETA.mkdir(parents=True, exist_ok=True)
    parcial = CARPETA / f"{mercado}.parcial"
    tabla.write_parquet(parcial)
    os.replace(parcial, CARPETA / f"{mercado}.parquet")


def _precios(c: httpx.Client, tickers: list[str], inicio: datetime) -> dict[str, tuple[float, float]]:
    fin = int(inicio.timestamp()) - ANTES
    salida = {}
    for i in range(0, len(tickers), 100):
        datos = kalshi.pedir(c, "/markets/candlesticks", {
            "market_tickers": ",".join(tickers[i : i + 100]), "start_ts": fin - 12 * 3600, "end_ts": fin,
            "period_interval": 60, "include_latest_before_start": "true",
        })  # fmt: skip
        for m in datos.get("markets") or []:
            velas = [v for v in m.get("candlesticks") or [] if v["end_period_ts"] <= fin]
            if velas:
                compra, venta = ((velas[-1].get(k) or {}).get("close_dollars") for k in ("yes_bid", "yes_ask"))
                if compra and venta:
                    salida[m["market_ticker"]] = (float(compra), float(venta))
    return salida


def actualizar(partidos: dict[tuple, tuple[int, datetime]], mercados: tuple[str, ...]) -> None:
    """`partidos`: (fecha, visita, local) -> (id, inicio), de la temporada en curso y ya jugados."""
    with kalshi.cliente() as c:
        for serie, mercado in kalshi.SERIES.items():
            if mercado in mercados:
                _actualizar_mercado(c, serie, mercado, partidos)


def _actualizar_mercado(c: httpx.Client, serie: str, mercado: str, partidos: dict) -> None:
    guardado = leer(mercado)
    vistos = set(guardado["partido_id"])
    por_partido: dict[tuple, list[dict]] = {}
    for m in kalshi.mercados(c, series_ticker=serie, status="settled"):
        evento = kalshi.leer_evento(m["ticker"])
        partido = evento and partidos.get(evento)
        if partido and partido[0] not in vistos and m.get("result") in ("yes", "no"):
            por_partido.setdefault(partido, []).append(m)

    def uno(par):
        (pid, inicio), lista = par
        precios = _precios(c, [m["ticker"] for m in lista], inicio)
        return [
            (m["ticker"], pid, clave_jugador(m.get("yes_sub_title", "").split(":")[0]), _siglas(m["ticker"]),
             m.get("floor_strike"), m["result"] == "yes", *precios[m["ticker"]])
            for m in lista if m["ticker"] in precios
        ]  # fmt: skip

    with ThreadPoolExecutor(4) as hilos:
        filas = [f for lote in hilos.map(uno, por_partido.items()) for f in lote]
    if filas:
        _guardar(mercado, pl.concat([guardado, pl.DataFrame(filas, schema=ESQUEMA, orient="row", strict=False)]))
    log.info("histórico %s: %d partidos nuevos, %d precios", mercado, len(por_partido), len(filas))


def _siglas(ticker: str) -> str:
    letras = "".join(x for x in ticker.rsplit("-", 1)[1] if x.isalpha())
    return kalshi.ABREV.get(letras, letras)
