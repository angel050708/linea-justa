"""Mercados NBA de Polymarket (API pública Gamma). No necesita clave."""

import json
import re
from collections.abc import Iterator
from datetime import date

import httpx

URL = "https://gamma-api.polymarket.com"
ETIQUETA_NBA = 745
TIPOS = {
    "points": "pts", "rebounds": "reb", "assists": "ast", "threes": "fg3", "steals": "stl", "blocks": "blk",
    "moneyline": "ganador", "spreads": "handicap", "totals": "total",
}  # fmt: skip
ABREV = {"GSW": "GS", "NOP": "NO", "NYK": "NY", "SAS": "SA", "UTA": "UTAH", "WAS": "WSH"}
PARTIDO = re.compile(r"^nba-([a-z]{2,4})-([a-z]{2,4})-(\d{4}-\d{2}-\d{2})$")
COMISION = 0.05  # del comprador: 0.05 x precio x (1 - precio)


def cliente() -> httpx.Client:
    # Sin compresión responde 406 en listas grandes; httpx la pide siempre.
    return httpx.Client(base_url=URL, timeout=30, headers={"User-Agent": "linea-justa"}, transport=httpx.HTTPTransport(retries=3))


def eventos(c: httpx.Client, paginas: int = 20) -> Iterator[dict]:
    cursor = None
    for _ in range(paginas):
        parametros = {"tag_id": ETIQUETA_NBA, "closed": "false", "limit": 50}
        respuesta = c.get("/events/keyset", params=parametros | ({"after_cursor": cursor} if cursor else {}))
        respuesta.raise_for_status()
        datos = respuesta.json()
        yield from datos.get("events") or []
        cursor = datos.get("next_cursor")
        if not cursor:
            return


def leer_evento(slug: str) -> tuple[date, str, str] | None:
    """'nba-tor-was-2026-12-22' -> (fecha, 'TOR', 'WSH'), visita y local con siglas de ESPN."""
    m = PARTIDO.match(slug)
    if m is None:
        return None
    visita, local = (ABREV.get(s.upper(), s.upper()) for s in (m[1], m[2]))
    return date.fromisoformat(m[3]), visita, local


def cuota_neta(precio: float) -> float | None:
    if not 0 < precio < 1:
        return None
    return 1 / (precio + COMISION * precio * (1 - precio))


def leer_mercado(m: dict) -> dict | None:
    """Precio de compra de cada resultado. `primero` y `segundo` son los nombres de los dos lados."""
    mercado = TIPOS.get(m.get("sportsMarketType") or "")
    compra, venta = m.get("bestBid"), m.get("bestAsk")
    if mercado is None or not m.get("acceptingOrders") or compra is None or venta is None:
        return None
    try:
        primero, segundo = json.loads(m["outcomes"])
    except (KeyError, TypeError, ValueError):
        return None
    return {
        "mercado": mercado, "linea": m.get("line"), "compra": float(compra), "venta": float(venta), "primero": primero,
        "segundo": segundo, "nombre": str(m.get("question", "")).split(":")[0].strip(),
        "liquidez": float(m["liquidity"]) if m.get("liquidity") else None,
    }  # fmt: skip
