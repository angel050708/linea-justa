"""Binomial negativa con dispersión variable y un desplazamiento por estadística.

La binomial negativa acierta la dispersión pero exagera la asimetría en puntos: deja la mediana unos
2 puntos porcentuales corta, todas las temporadas. El desplazamiento F -> Phi(Phi^-1(F) - d) lo corrige.
"""

import numpy as np
from scipy import optimize, stats

MUESTRA = 20_000

MAXIMOS = {
    "pts": 80,
    "reb": 40,
    "ast": 32,
    "fg3": 18,
    "stl": 12,
    "blk": 14,
    "tov": 14,
    "pra": 110,
    "pr": 95,
    "pa": 95,
    "ra": 55,
}


def _alfa(coef, media, minutos):
    exponente = coef[0] + coef[1] * np.log(media) + coef[2] * np.log(minutos)
    return np.exp(np.clip(exponente, -9, 2))


def _nb(media, alfa):
    n = 1 / alfa
    return n, n / (n + media)


def ajustar(real, media, minutos) -> list[float]:
    """Máxima verosimilitud de la dispersión: varianza = media + alfa * media²."""
    real, media, minutos = (np.asarray(x, float) for x in (real, media, minutos))
    if len(real) > MUESTRA:
        elegidos = np.random.default_rng(3).choice(len(real), MUESTRA, replace=False)
        real, media, minutos = real[elegidos], media[elegidos], minutos[elegidos]

    def perdida(coef):
        return -stats.nbinom.logpmf(real, *_nb(media, _alfa(coef, media, minutos))).mean()

    ajuste = optimize.minimize(
        perdida, [-2.0, 0.0, 0.0], method="Nelder-Mead", options={"maxiter": 250, "xatol": 1e-3, "fatol": 1e-6}
    )
    return [*(float(x) for x in ajuste.x), 0.0]


def medir_desplazamiento(tabla: np.ndarray, real, linea) -> float:
    """Cuánto mover la distribución (en desviaciones) para que "más" ocurra tanto como se dice."""
    observada = float((np.asarray(real) > linea).mean())
    z = stats.norm.ppf(np.clip(prob_mas(tabla, linea), 1e-6, 1 - 1e-6))
    return float(optimize.brentq(lambda d: stats.norm.cdf(z + d).mean() - observada, -1, 1))


def pmf(estadistica: str, media, minutos, coef) -> np.ndarray:
    """Matriz (jugadores x valores). La cola se acumula en el último valor para que sume 1."""
    media, minutos = np.atleast_1d(np.asarray(media, float)), np.atleast_1d(np.asarray(minutos, float))
    k = np.arange(MAXIMOS[estadistica] + 1)
    n, p = _nb(media, _alfa(coef, media, minutos))
    acumulada = stats.nbinom.cdf(k[None, :], n[:, None], p[:, None])
    if coef[3]:
        acumulada = stats.norm.cdf(stats.norm.ppf(acumulada) - coef[3])
    acumulada[:, -1] = 1.0
    return np.diff(acumulada, axis=1, prepend=0.0)


def prob_mas(tabla: np.ndarray, linea) -> np.ndarray:
    """P(más) sin contar el empate, que devuelve la apuesta: P(X > línea) / P(X != línea)."""
    linea = np.broadcast_to(np.asarray(linea, float), tabla.shape[:1])
    k = np.arange(tabla.shape[1])[None, :]
    arriba = (tabla * (k > linea[:, None])).sum(axis=1)
    abajo = (tabla * (k < linea[:, None])).sum(axis=1)
    return arriba / np.maximum(arriba + abajo, 1e-12)


def linea_equilibrada(tabla: np.ndarray) -> np.ndarray:
    """La línea .5 que deja ambos lados más parejos: donde una casa la pondría."""
    arriba = 1 - np.cumsum(tabla, axis=1)
    return np.abs(arriba - 0.5).argmin(axis=1) + 0.5


def puntaje_normal(tabla: np.ndarray, real, azar: np.random.Generator) -> np.ndarray:
    """Residuo normal aleatorizado: N(0,1) si la distribución está bien calibrada."""
    real = np.minimum(np.asarray(real, int), tabla.shape[1] - 1)
    acumulada = np.cumsum(tabla, axis=1)
    filas = np.arange(len(real))
    hasta = acumulada[filas, real]
    antes = np.where(real > 0, acumulada[filas, np.maximum(real - 1, 0)], 0.0)
    u = antes + azar.random(len(real)) * (hasta - antes)
    return stats.norm.ppf(np.clip(u, 1e-5, 1 - 1e-5))
