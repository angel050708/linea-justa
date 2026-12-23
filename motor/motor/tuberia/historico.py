"""Carga de los datos ya normalizados."""

from dataclasses import dataclass
from datetime import date

import polars as pl

from motor.config import PRIMERA_TEMPORADA
from motor.datos import catalogo, normalizar


@dataclass
class Historico:
    jugadores: pl.DataFrame
    equipos: pl.DataFrame
    estados: pl.DataFrame
    calendario: pl.DataFrame

    @classmethod
    def cargar(cls, hoy: date) -> "Historico":
        temporadas = list(range(PRIMERA_TEMPORADA, catalogo.temporada_actual(hoy) + 1))
        jugadores = normalizar.jugadores_partido(catalogo.leer("jugadores", temporadas))
        return cls(
            jugadores,
            normalizar.equipos_partido(jugadores),
            normalizar.reporte_oficial(catalogo.leer("reporte", temporadas), jugadores),
            normalizar.calendario(catalogo.leer("calendario", temporadas)),
        )

    def partidos(self) -> pl.DataFrame:
        """Partidos jugados, uno por fila, con margen y total reales."""
        return self.equipos.filter("es_local").select(
            "partido_id",
            "temporada",
            "playoffs",
            "fecha",
            "inicio",
            pl.col("equipo_id").alias("local_id"),
            pl.col("rival_id").alias("visita_id"),
            (pl.col("pts") - pl.col("pts_rival")).alias("margen"),
            (pl.col("pts") + pl.col("pts_rival")).alias("total"),
        )
