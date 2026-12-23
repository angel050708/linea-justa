"""Mercados NBA de Kalshi: bolsa pública con precios reales de compra y venta. No necesita clave."""

import logging
import re
import threading
import time
from collections.abc import Iterator
from datetime import date

import httpx

URL = "https://api.elections.kalshi.com/trade-api/v2"
SERIES = {
    "KXNBAPTS": "pts", "KXNBAREB": "reb", "KXNBAAST": "ast", "KXNBA3PT": "fg3", "KXNBASTL": "stl", "KXNBABLK": "blk",
    "KXNBAPRA": "pra", "KXNBAGAME": "ganador", "KXNBASPREAD": "handicap", "KXNBATOTAL": "total",
}  # fmt: skip
ABREV = {"GSW": "GS", "NOP": "NO", "NYK": "NY", "SAS": "SA", "UTA": "UTAH", "WAS": "WSH"}
MESES = {m: i for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(), 1)}
EVENTO = re.compile(r"^(\d{2})([A-Z]{3})(\d{2})([A-Z]{3})([A-Z]{3})$")
COMISION = 0.07  # del comprador: 0.07 x precio x (1 - precio) por contrato
log = logging.getLogger(__name__)


def cliente() -> httpx.Client:
    return httpx.Client(base_url=URL, timeout=30, headers={"User-Agent": "linea-justa"}, transport=httpx.HTTPTransport(retries=3))


class _Ritmo:
    """Separa las consultas: el límite público es por IP y no se publica cuánto es."""

    def __init__(self, por_segundo: float) -> None:
        self.pausa, self.siguiente, self.candado = 1 / por_segundo, 0.0, threading.Lock()

    def esperar(self) -> None:
        with self.candado:
            turno = max(self.siguiente, time.monotonic())
            self.siguiente = turno + self.pausa
        time.sleep(max(0.0, turno - time.monotonic()))

    def frenar(self, segundos: float) -> None:
        with self.candado:
            self.siguiente = max(self.siguiente, time.monotonic() + segundos)


_ritmo = _Ritmo(4)


def pedir(c: httpx.Client, ruta: str, parametros: dict, intentos: int = 8) -> dict:
    for n in range(intentos):
        _ritmo.esperar()
        respuesta = c.get(ruta, params=parametros)
        if respuesta.status_code != 429:
            respuesta.raise_for_status()
            return respuesta.json()
        espera = respuesta.headers.get("retry-after", "")
        _ritmo.frenar(float(espera) if espera.isdigit() else min(2.0**n, 30))
    raise httpx.HTTPError("Kalshi sigue limitando las consultas")


def mercados(c: httpx.Client, ruta: str = "/markets", **filtros) -> Iterator[dict]:
    cursor = None
    while True:
        datos = pedir(c, ruta, {"limit": 1000, **filtros} | ({"cursor": cursor} if cursor else {}))
        yield from datos.get("markets") or []
        cursor = datos.get("cursor")
        if not cursor:
            return


def leer_evento(ticker: str) -> tuple[date, str, str] | None:
    """'KXNBAPTS-26DEC22TORWAS-...' -> (2026-12-22, 'TOR', 'WSH'), visita y local con siglas de ESPN."""
    partes = ticker.split("-")
    m = EVENTO.match(partes[1]) if len(partes) > 1 else None
    if m is None or m[2] not in MESES:
        return None
    visita, local = (ABREV.get(s, s) for s in (m[4], m[5]))
    return date(2000 + int(m[1]), MESES[m[2]], int(m[3])), visita, local


def cuota_neta(precio: float) -> float | None:
    """Cuota decimal real de comprar a ese precio, con la comisión incluida."""
    if not 0 < precio < 1:
        return None
    return 1 / (precio + COMISION * precio * (1 - precio))
