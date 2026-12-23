"""Guarda y carga una versión completa del modelo. Texto y JSON: cargar un modelo no ejecuta código."""

import json
import os
import re
import shutil
from dataclasses import asdict, dataclass

import lightgbm as lgb

from motor.config import BASE, MODELOS
from motor.modelos.jugador import ModeloJugador
from motor.modelos.partido import ModeloPartido


@dataclass
class Paquete:
    version: str
    jugador: ModeloJugador
    partido: ModeloPartido
    correlacion: dict
    prob_jugar: dict[str, float]


def guardar(p: Paquete) -> None:
    destino = MODELOS / p.version
    parcial = MODELOS / f".{p.version}"
    shutil.rmtree(parcial, ignore_errors=True)
    parcial.mkdir(parents=True)
    p.jugador.minutos.save_model(parcial / "minutos.txt")
    for s, modelo in p.jugador.conteo.items():
        modelo.save_model(parcial / f"{s}.txt")
    (parcial / "ajustes.json").write_text(
        json.dumps(
            {
                "dispersion": p.jugador.dispersion,
                "sesgo": p.jugador.sesgo,
                "dispersion_simple": p.jugador.dispersion_simple,
                "partido": asdict(p.partido),
                "correlacion": p.correlacion,
                "prob_jugar": p.prob_jugar,
            }
        )
    )
    os.replace(parcial, destino)


def cargar(version: str) -> Paquete:
    if not re.fullmatch(r"[0-9]{8}-[0-9]{6}", version):
        raise ValueError("Versión de modelo inválida")
    carpeta = MODELOS / version
    ajustes = json.loads((carpeta / "ajustes.json").read_text())
    jugador = ModeloJugador(
        lgb.Booster(model_file=carpeta / "minutos.txt"),
        {s: lgb.Booster(model_file=carpeta / f"{s}.txt") for s in BASE},
        ajustes["dispersion"],
        ajustes["sesgo"],
        ajustes["dispersion_simple"],
    )
    return Paquete(version, jugador, ModeloPartido.desde(ajustes["partido"]), ajustes["correlacion"], ajustes["prob_jugar"])


def limpiar(conservar: int = 4) -> None:
    versiones = sorted(d for d in MODELOS.iterdir() if d.is_dir() and not d.name.startswith("."))
    for vieja in versiones[:-conservar]:
        shutil.rmtree(vieja)
