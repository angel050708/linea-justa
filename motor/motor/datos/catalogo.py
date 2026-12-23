"""Descarga de los conjuntos públicos de sportsdataverse (GitHub Releases)."""

import json
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date
from email.utils import parsedate_to_datetime

import httpx
import polars as pl

from motor.config import CRUDOS, PRIMERA_TEMPORADA

REPO = "sportsdataverse/sportsdataverse-data"
log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Conjunto:
    clave: str
    etiqueta: str
    archivo: str
    historico: bool = True


CONJUNTOS = (
    Conjunto("jugadores", "espn_nba_player_boxscores", "player_box_{t}.parquet"),
    Conjunto("equipos", "espn_nba_team_boxscores", "team_box_{t}.parquet"),
    Conjunto("calendario", "espn_nba_schedules", "nba_schedule_{t}.parquet"),
    Conjunto("reporte", "nba_stats_injury_report", "injury_report_{t}.parquet"),
    Conjunto("lesiones", "espn_nba_injuries", "injuries_{t}.parquet", historico=False),
    Conjunto("plantillas", "espn_nba_rosters", "rosters_{t}.parquet", historico=False),
    Conjunto("cuotas_yahoo", "yahoo_nba_odds", "odds_{t}.parquet", historico=False),
    Conjunto("cuotas_espn", "espn_nba_event_odds", "event_odds_{t}.parquet", historico=False),
)


def temporada_actual(hoy: date) -> int:
    """La temporada se nombra por el año en que termina; cambia en septiembre."""
    return hoy.year + (hoy.month >= 9)


def ruta(clave: str, temporada: int):
    return CRUDOS / clave / f"{temporada}.parquet"


def leer(clave: str, temporadas: list[int]) -> pl.DataFrame:
    partes = [pl.read_parquet(ruta(clave, t)) for t in temporadas if ruta(clave, t).exists()]
    if not partes:
        raise FileNotFoundError(f"No hay datos de {clave} para {temporadas}")
    return pl.concat(partes, how="diagonal_relaxed")


def _url(conjunto: Conjunto, temporada: int) -> str:
    return f"https://github.com/{REPO}/releases/download/{conjunto.etiqueta}/{conjunto.archivo.format(t=temporada)}"


def _descargar(cliente: httpx.Client, conjunto: Conjunto, temporada: int, anterior: str | None) -> str | None:
    """Baja el archivo si cambió. Devuelve su fecha de modificación."""
    destino = ruta(conjunto.clave, temporada)
    with cliente.stream("GET", _url(conjunto, temporada)) as respuesta:
        respuesta.raise_for_status()
        fecha = parsedate_to_datetime(respuesta.headers["last-modified"]).isoformat()
        if fecha == anterior and destino.exists():
            return fecha
        contenido = respuesta.read()
    destino.parent.mkdir(parents=True, exist_ok=True)
    parcial = destino.with_suffix(".parcial")
    parcial.write_bytes(contenido)
    pl.read_parquet_schema(parcial)  # Un archivo cortado no debe reemplazar al bueno.
    os.replace(parcial, destino)
    log.info("nuevo: %s %d", conjunto.clave, temporada)
    return fecha


def _al_dia(cliente: httpx.Client, conjunto: Conjunto, temporada: int, anterior: str | None) -> str | None:
    """Si la fuente falla se sigue con la última copia buena; sin copia, no se puede continuar."""
    try:
        return _descargar(cliente, conjunto, temporada, anterior)
    except (httpx.HTTPError, pl.exceptions.PolarsError, KeyError, ValueError) as error:
        if not ruta(conjunto.clave, temporada).exists():
            raise RuntimeError(f"Falta {conjunto.clave} {temporada} y no se pudo bajar") from error
        log.warning("%s %d no se pudo actualizar (%s): sigo con la copia", conjunto.clave, temporada, type(error).__name__)
        return anterior


def actualizar(hoy: date, todo: bool = False) -> list[dict]:
    """Revisa la temporada en curso; las pasadas solo si faltan, o todas con `todo`.

    Usa los enlaces de descarga y no la API de GitHub, que solo permite 60 consultas por hora.
    """
    actual = temporada_actual(hoy)
    CRUDOS.mkdir(parents=True, exist_ok=True)
    indice = CRUDOS / "indice.json"
    vistos = json.loads(indice.read_text()) if indice.exists() else {}
    revisar = [
        (c, t)
        for c in CONJUNTOS
        for t in (range(PRIMERA_TEMPORADA, actual + 1) if c.historico else [actual])
        if t == actual or todo or not ruta(c.clave, t).exists()
    ]
    transporte = httpx.HTTPTransport(retries=3)
    cabeceras = {"User-Agent": "linea-justa"}
    with httpx.Client(timeout=60, follow_redirects=True, transport=transporte, headers=cabeceras) as cliente:
        with ThreadPoolExecutor(6) as hilos:
            fechas = list(hilos.map(lambda x: _al_dia(cliente, *x, vistos.get(f"{x[0].clave}/{x[1]}")), revisar))
    vistos |= {f"{c.clave}/{t}": fecha for (c, t), fecha in zip(revisar, fechas, strict=True)}
    parcial = indice.with_suffix(".parcial")
    parcial.write_text(json.dumps(vistos))
    os.replace(parcial, indice)
    return [{"nombre": c.clave, "actualizada": vistos.get(f"{c.clave}/{actual}")} for c in CONJUNTOS]
