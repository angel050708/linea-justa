"""Validación hacia adelante: cada temporada se proyecta con modelos que solo vieron las anteriores."""

import numpy as np
import polars as pl

from motor.config import COMBINADAS, ESTADISTICAS
from motor.modelos import distribucion
from motor.modelos.jugador import MIN_JUEGOS, MIN_ROL, ModeloJugador, linea_base, real
from motor.modelos.partido import ModeloPartido


def _perdida(p, gana):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return float(-np.where(gana, np.log(p), np.log(1 - p)).mean())


def _metricas(modelo: ModeloJugador, filas: pl.DataFrame, s: str) -> dict:
    y, simple = real(filas, s), linea_base(filas, s)
    tabla_simple = modelo.pmf_simple(filas, s)
    linea = modelo.linea_estimada(filas, s)
    partes = COMBINADAS.get(s, (s,))

    def promedio(sufijo):
        return sum(filas[f"{p}_{sufijo}"].fill_null(filas[f"base_{p}"]).to_numpy() for p in partes)

    p = distribucion.prob_mas(modelo.pmf(filas, s), linea)
    p_simple = distribucion.prob_mas(tabla_simple, linea)
    gana = y > linea
    return {
        "estadistica": s,
        "n": len(y),
        "mae": np.abs(y - filas[f"mu_{s}"].to_numpy()).mean(),
        "maeTemporada": np.abs(y - promedio("temp")).mean(),
        "maeUltimos10": np.abs(y - promedio("10")).mean(),
        "maeMultiplicativo": np.abs(y - simple).mean(),
        "logLoss": _perdida(p, gana),
        "logLossBase": _perdida(p_simple, gana),
        "p": p,
        "gana": gana,
    }


def _calibracion(p: np.ndarray, gana: np.ndarray) -> list[dict]:
    tramo = np.clip((p * 20).astype(int), 0, 19)
    return [
        {
            "predicha": float(p[tramo == k].mean()),
            "observada": float(gana[tramo == k].mean()),
            "muestras": int((tramo == k).sum()),
        }
        for k in range(20)
        if (tramo == k).sum() >= 100
    ]


def residuos(modelo: ModeloJugador, filas: pl.DataFrame) -> pl.DataFrame:
    azar = np.random.default_rng(5)
    return filas.select("partido_id", "equipo_id", "es_local").with_columns(
        *(pl.Series(f"z_{s}", distribucion.puntaje_normal(modelo.pmf(filas, s), real(filas, s), azar)) for s in ESTADISTICAS)
    )


def jugadores(filas: pl.DataFrame, temporadas: list[int]) -> tuple[dict, pl.DataFrame, pl.DataFrame, ModeloJugador]:
    """Devuelve métricas, proyecciones fuera de muestra, residuos normales y el modelo de la última temporada.

    La primera temporada solo calibra; las métricas salen de las siguientes.
    """
    proyectadas, resultados, normales = [], [], []
    for t in temporadas:
        modelo = ModeloJugador.entrenar(filas.filter(pl.col("temporada") < t))
        prueba = filas.filter((pl.col("temporada") == t) & (pl.col("juegos_total") >= MIN_JUEGOS))
        cruda = modelo.proyectar(prueba)
        if proyectadas:
            modelo.calibrar(pl.concat(proyectadas))
            con_rol = modelo.proyectar(prueba).filter(pl.col("min_proy") >= MIN_ROL)
            resultados += [_metricas(modelo, con_rol, s) for s in ESTADISTICAS]
            normales.append(residuos(modelo, con_rol))
        proyectadas.append(cruda)

    por_estadistica, calibracion = [], []
    for s in ESTADISTICAS:
        partes = [r for r in resultados if r["estadistica"] == s]
        n = sum(r["n"] for r in partes)
        p, gana = np.concatenate([r["p"] for r in partes]), np.concatenate([r["gana"] for r in partes])
        puntos = _calibracion(p, gana)
        calibracion += [{"estadistica": s, **c} for c in puntos]
        error = sum(abs(c["predicha"] - c["observada"]) * c["muestras"] for c in puntos) / sum(c["muestras"] for c in puntos)
        por_estadistica.append(
            {
                "estadistica": s,
                "muestras": n,
                "errorCalibracion": float(error),
                **{
                    m: float(sum(r[m] * r["n"] for r in partes) / n)
                    for m in ("mae", "maeTemporada", "maeUltimos10", "maeMultiplicativo", "logLoss", "logLossBase")
                },
            }
        )
    todas_p = np.concatenate([r["p"] for r in resultados])
    todas_g = np.concatenate([r["gana"] for r in resultados])
    calibracion += [{"estadistica": "todas", **c} for c in _calibracion(todas_p, todas_g)]
    metricas = {
        "temporadas": [f"{t - 1}-{t % 100:02d}" for t in temporadas[1:]],
        "porEstadistica": por_estadistica,
        "calibracion": calibracion,
    }
    return metricas, pl.concat(proyectadas), pl.concat(normales), modelo


def partidos(tabla: pl.DataFrame, temporadas: list[int]) -> tuple[dict, pl.DataFrame]:
    pruebas = []
    for t in temporadas:
        modelo = ModeloPartido.entrenar(tabla.filter(pl.col("temporada") < t))
        pruebas.append(
            modelo.proyectar(tabla.filter(pl.col("temporada") == t)).with_columns(
                ((pl.col("margen") - pl.col("mu_margen")) / modelo.sigma_margen).alias("z_margen"),
                ((pl.col("total") - pl.col("mu_total")) / modelo.sigma_total).alias("z_total"),
            )
        )
    t = pl.concat(pruebas)
    gana, p = (t["margen"] > 0).to_numpy(), t["prob_local"].to_numpy()
    return {
        "juegos": t.height,
        "maeMargen": float((t["margen"] - t["mu_margen"]).abs().mean()),
        "maeTotal": float((t["total"] - t["mu_total"]).abs().mean()),
        "logLossGanador": _perdida(p, gana),
        "aciertoGanador": float((gana == (p > 0.5)).mean()),
    }, t.select("partido_id", "z_margen", "z_total")
