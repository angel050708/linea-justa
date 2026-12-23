"""Distribución que implican los precios, para valorar cualquier línea y no solo las que cotizan.

Se parte de la forma del modelo y se mueve y estira hasta pasar por las probabilidades del mercado.
"""

import numpy as np
from scipy import stats

EPS = 1e-5
RIGIDEZ = 0.35  # cuánto cuesta cambiar el ancho: con una sola línea solo se mueve el centro


def _logit(p):
    p = np.clip(p, EPS, 1 - EPS)
    return np.log(p / (1 - p))


def mezclar(p_modelo, p_mercado, peso: float):
    return 1 / (1 + np.exp(-(peso * _logit(p_modelo) + (1 - peso) * _logit(p_mercado))))


def _ajuste(x: np.ndarray, y: np.ndarray, rigidez: float = RIGIDEZ) -> tuple[float, float]:
    """y = a + b x, con b atraído hacia 1. Pesan más las líneas cercanas al 50 %, que son las líquidas."""
    w = stats.norm.pdf(y)
    mx, my = np.average(x, weights=w), np.average(y, weights=w)
    b = (np.sum(w * (x - mx) * (y - my)) + rigidez) / (np.sum(w * (x - mx) ** 2) + rigidez)
    b = float(np.clip(b, 0.6, 1.6))
    return float(my - b * mx), b


def de_conteo(pmf_modelo, puntos: list[tuple[float, float]]) -> np.ndarray:
    """`puntos`: (línea, probabilidad de más) sin margen."""
    acumulada = np.clip(np.cumsum(np.asarray(pmf_modelo, float)), EPS, 1 - EPS)
    z = stats.norm.ppf(acumulada)
    lineas = np.array([p[0] for p in puntos])
    x = z[np.clip(np.floor(lineas).astype(int), 0, len(z) - 1)]
    y = stats.norm.ppf(np.clip(1 - np.array([p[1] for p in puntos]), EPS, 1 - EPS))
    a, b = _ajuste(x, y)
    nueva = stats.norm.cdf(a + b * z)
    nueva[-1] = 1.0
    return np.diff(nueva, prepend=0.0)


def mezcla_conteo(pmf_modelo, pmf_mercado, peso: float) -> np.ndarray:
    a, b = (np.cumsum(np.asarray(p, float)) for p in (pmf_modelo, pmf_mercado))
    final = mezclar(a, b, peso)
    final[-1] = 1.0
    return np.diff(final, prepend=0.0)


def de_normal(puntos: list[tuple[float, float]], sigma: float) -> tuple[float, float]:
    """(media, sigma) de un margen o total cuyas probabilidades de superar cada umbral son `puntos`."""
    umbral, prob = np.array([p[0] for p in puntos], float), np.array([p[1] for p in puntos], float)
    y = -stats.norm.ppf(np.clip(prob, EPS, 1 - EPS))  # (umbral - media) / sigma
    a, b = _ajuste(umbral / sigma, y, rigidez=0.05)  # una escalera de partido trae decenas de líneas
    return float(-a * sigma / b), float(sigma / b)
