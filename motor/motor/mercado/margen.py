"""Cuotas, margen de la casa y tamaño de apuesta. Cuotas decimales, probabilidades 0..1."""

import math
from collections.abc import Iterable
from statistics import median

_EPS = 1e-6


def americana_a_decimal(americana: float) -> float:
    if abs(americana) < 100:
        raise ValueError(f"Cuota americana inválida: {americana}")
    return 1 + (americana / 100 if americana > 0 else 100 / -americana)


def sin_margen(cuota_a: float, cuota_b: float) -> float:
    """Probabilidad del lado A sin margen, por el método de potencia: p_a^k + p_b^k = 1.

    Reparte más margen al lado improbable, como hacen las casas. Si no converge, reparto proporcional.
    """
    if cuota_a <= 1 or cuota_b <= 1:
        raise ValueError("Las cuotas decimales deben ser mayores que 1")
    a, b = 1 / cuota_a, 1 / cuota_b
    exponente = _exponente(a, b)
    return a / (a + b) if exponente is None else a**exponente


def _exponente(a: float, b: float, tope: float = 1000.0) -> float | None:
    """La suma baja al subir k (vale 2 en k=0): se busca por bisección dónde cruza 1."""
    if a**tope + b**tope > 1:
        return None
    bajo, alto = 0.0, tope
    for _ in range(100):
        medio = (bajo + alto) / 2
        if a**medio + b**medio > 1:
            bajo = medio
        else:
            alto = medio
    return (bajo + alto) / 2


def consenso(pares: Iterable[tuple[float | None, float | None]], minimo: int = 3) -> float | None:
    """Mediana entre casas. Cada par son las dos cuotas de una casa para la misma línea."""
    probs = [sin_margen(a, b) for a, b in pares if a is not None and b is not None]
    return median(probs) if probs and len(probs) >= minimo else None


def _logit(p: float) -> float:
    p = min(max(p, _EPS), 1 - _EPS)
    return math.log(p / (1 - p))


def mezclar(prob_modelo: float, prob_mercado: float | None, peso_modelo: float) -> float:
    """Promedio en log-odds. Sin mercado queda el modelo."""
    if prob_mercado is None:
        return prob_modelo
    z = peso_modelo * _logit(prob_modelo) + (1 - peso_modelo) * _logit(prob_mercado)
    return 1 / (1 + math.exp(-z))


def ev(prob: float, cuota: float) -> float:
    """Ganancia esperada por unidad apostada."""
    return prob * cuota - 1


def kelly(prob: float, cuota: float, fraccion: float = 0.25, tope: float = 0.02) -> float:
    """Fracción de la banca: Kelly fraccionado con tope. Cero si no hay ventaja."""
    if cuota <= 1:
        return 0.0
    completo = ev(prob, cuota) / (cuota - 1)
    return min(max(completo * fraccion, 0.0), tope)


def cuota_minima(prob: float, margen_ev: float = 0.03) -> float:
    return (1 + margen_ev) / prob
