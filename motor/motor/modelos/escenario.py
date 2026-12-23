"""Recalcula un partido con otras bajas, sin guardar nada."""

import os
import shutil
from functools import lru_cache

import polars as pl

from motor.config import DATOS
from motor.modelos import servir
from motor.modelos.almacen import Paquete, cargar
from motor.modelos.parlay import version_activa
from motor.modelos.partido import variables
from motor.variables.construir import con_bajas
from motor.variables.plantilla import repartir

CARPETA = DATOS / "escenario"
ARCHIVOS = ("filas", "panel", "fuerza", "partidos")


def guardar(corrida: int, **tablas: pl.DataFrame) -> None:
    """Cada corrida escribe su carpeta y al final mueve el puntero: la API nunca lee una mezcla."""
    destino = CARPETA / str(corrida)
    destino.mkdir(parents=True, exist_ok=True)
    for nombre in ARCHIVOS:
        tablas[nombre].write_parquet(destino / f"{nombre}.parquet")
    parcial = CARPETA / "actual.parcial"
    parcial.write_text(str(corrida))
    os.replace(parcial, CARPETA / "actual")
    viejas = sorted((d for d in CARPETA.iterdir() if d.is_dir()), key=lambda d: int(d.name))[:-2]
    for vieja in viejas:
        shutil.rmtree(vieja)


def _leer(partido_id: int) -> list[pl.DataFrame]:
    try:
        carpeta = CARPETA / str(int((CARPETA / "actual").read_text()))
        return [pl.read_parquet(carpeta / f"{n}.parquet").filter(pl.col("partido_id") == partido_id) for n in ARCHIVOS]
    except FileNotFoundError as error:
        raise LookupError("Aún no hay datos para escenarios") from error


@lru_cache(maxsize=1)
def _paquete(version: str) -> Paquete:
    return cargar(version)


def _mover(panel: pl.DataFrame, fuera: list[int], juegan: list[int]) -> pl.DataFrame:
    es_baja, es_alta = pl.col("jugador_id").is_in(fuera), pl.col("jugador_id").is_in(juegan)
    return repartir(
        panel.with_columns(
            pl.when(es_baja).then(0.0).when(es_alta).then(1.0).otherwise(pl.col("prob_jugar")).alias("prob_jugar"),
            pl.when(es_baja)
            .then(pl.lit("fuera"))
            .when(es_alta)
            .then(pl.lit("probable"))
            .otherwise(pl.col("estado"))
            .alias("estado"),
        )
    )


def recalcular(con, partido_id: int, fuera: list[int], juegan: list[int]) -> dict:
    if set(fuera) & set(juegan):
        raise ValueError("Un jugador no puede estar fuera y jugar")
    paquete = _paquete(version_activa(con))
    filas, panel, fuerza, partidos = _leer(partido_id)
    if filas.is_empty():
        raise LookupError("El partido no está en la próxima jornada")
    if not set(fuera) | set(juegan) <= set(panel["jugador_id"]):
        raise ValueError("Jugador ajeno al partido")
    panel = _mover(panel, fuera, juegan)
    tabla = variables(fuerza, panel, partidos).with_columns(
        # El descanso depende del calendario completo, que aquí no está: se conserva el ya calculado.
        *(partidos[c] for c in ("descanso_l", "descanso_v", "d_descanso", "atras_l", "atras_v"))
    )
    publicas = [
        {("promedio10" if k == "promedio_10" else k): v for k, v in p.items() if not k.startswith("_")}
        for p in servir.proyecciones(paquete, con_bajas(filas, panel))
    ]
    return {
        "partido_id": partido_id,
        "proyecciones": publicas,
        "proyeccion": servir.proyeccion_partido(paquete, tabla)[partido_id],
    }
