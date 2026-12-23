"""Probabilidad de cualquier jugada a partir de lo ya publicado."""

import numpy as np

from motor.config import ESTADISTICAS
from motor.modelos.distribucion import prob_mas
from motor.modelos.partido import prob_mayor

LADOS = {"ganador": ("local", "visita"), "handicap": ("local", "visita")}
LIMITE = 1e-4


def probabilidad(mercado: str, lado: str, linea: float | None, *, pmf=None, partido: dict | None = None) -> float:
    if lado not in LADOS.get(mercado, ("mas", "menos")):
        raise ValueError(f"Lado {lado} no válido para {mercado}")
    if mercado != "ganador" and (linea is None or not np.isfinite(linea) or linea * 2 != int(linea * 2)):
        raise ValueError("Línea inválida")
    if mercado in ESTADISTICAS:
        positiva = float(prob_mas(np.asarray(pmf, float)[None, :], linea)[0])
    elif mercado == "total":
        positiva = prob_mayor(linea, partido["total"], partido["sigma_total"])
    elif mercado == "ganador":
        positiva = partido["prob_local"]
    else:  # La línea es la del lado elegido: local -3.5 gana si el margen supera 3.5.
        umbral = -linea if lado == "local" else linea
        positiva = prob_mayor(umbral, partido["margen"], partido["sigma_margen"])
    prob = positiva if lado in ("mas", "local") else 1 - positiva
    return float(np.clip(prob, LIMITE, 1 - LIMITE))
