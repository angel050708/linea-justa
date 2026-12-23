"""Correlación entre resultados del mismo partido, medida en los residuos del modelo."""

import numpy as np
import polars as pl
from scipy import stats

from motor.config import ESTADISTICAS

SIMULACIONES = 200_000
N = len(ESTADISTICAS)
IDX = {s: i for i, s in enumerate(ESTADISTICAS)}


def medir(residuos: pl.DataFrame) -> dict:
    """`residuos`: partido_id, equipo_id, z_<estadística>, z_margen (de su equipo) y z_total."""
    z = residuos.select([f"z_{s}" for s in ESTADISTICAS]).to_numpy()
    llaves = residuos.select("partido_id", "equipo_id").with_row_index("i")
    companeros, rivales = np.zeros((N, N)), np.zeros((N, N))
    pares_c = pares_r = 0
    for _, partido in llaves.group_by("partido_id"):
        lados = [z[g["i"].to_numpy()] for _, g in partido.group_by("equipo_id")]
        for a in lados:
            suma = a.sum(axis=0)
            companeros += np.outer(suma, suma) - a.T @ a
            pares_c += len(a) * (len(a) - 1)
        if len(lados) == 2:
            cruz = np.outer(lados[0].sum(axis=0), lados[1].sum(axis=0))
            rivales += cruz + cruz.T
            pares_r += 2 * len(lados[0]) * len(lados[1])
    juego = residuos.select("z_margen", "z_total").to_numpy()
    con_juego = np.corrcoef(np.hstack([z, juego]).T)[:N, N:]
    redondear = lambda m: np.round(m, 4).tolist()  # noqa: E731
    return {
        "mismo": redondear(np.corrcoef(z.T)),
        "companeros": redondear(companeros / max(pares_c, 1)),
        "rivales": redondear(rivales / max(pares_r, 1)),
        "margen": redondear(con_juego[:, 0]),
        "total": redondear(con_juego[:, 1]),
    }


def entre(tabla: dict, a: dict, b: dict) -> float:
    """Correlación latente entre dos patas orientadas a "más" (o a "gana el local").

    Pata: partido_id, equipo_id, jugador_id, local_id, mercado.
    """
    if a["partido_id"] != b["partido_id"]:
        return 0.0
    if a["mercado"] not in IDX and b["mercado"] not in IDX:
        return 1.0 if (a["mercado"] == "total") == (b["mercado"] == "total") else 0.0
    if a["mercado"] not in IDX:
        a, b = b, a
    i = IDX[a["mercado"]]
    if b["mercado"] == "total":
        return tabla["total"][i]
    if b["mercado"] not in IDX:
        return tabla["margen"][i] * (1 if a["equipo_id"] == a["local_id"] else -1)
    j = IDX[b["mercado"]]
    if a["jugador_id"] == b["jugador_id"]:
        return tabla["mismo"][i][j]
    return tabla["companeros" if a["equipo_id"] == b["equipo_id"] else "rivales"][i][j]


def _valida(matriz: np.ndarray) -> np.ndarray:
    """La correlación válida más cercana: las medidas por pares pueden no ser coherentes entre sí."""
    valores, vectores = np.linalg.eigh(matriz)
    m = vectores @ np.diag(np.clip(valores, 1e-6, None)) @ vectores.T
    d = np.sqrt(np.diag(m))
    return m / np.outer(d, d)


def conjunta(tabla: dict, patas: list[dict]) -> float:
    """Probabilidad de que ganen todas. Cada pata trae `prob` y `signo` (+1 más/local, -1 menos/visita)."""
    if len(patas) == 1:
        return patas[0]["prob"]
    signos = np.array([p["signo"] for p in patas])
    m = np.array([[1.0 if i == j else entre(tabla, a, b) for j, b in enumerate(patas)] for i, a in enumerate(patas)])
    m = _valida(m * np.outer(signos, signos))
    independientes = np.allclose(m, np.eye(len(patas)), atol=1e-6)
    if independientes:
        return float(np.prod([p["prob"] for p in patas]))
    azar = np.random.default_rng(11).standard_normal((SIMULACIONES // 2, len(patas)))
    muestras = np.vstack([azar, -azar]) @ np.linalg.cholesky(m).T
    umbral = stats.norm.ppf([p["prob"] for p in patas])
    simulada = float((muestras <= umbral).all(axis=1).mean())
    # Nunca por encima de la pata más débil; ni cero por falta de muestras.
    return float(np.clip(simulada, 0.5 / SIMULACIONES, min(p["prob"] for p in patas)))
