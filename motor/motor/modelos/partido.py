"""Margen, total y probabilidad de ganar de cada partido."""

from dataclasses import dataclass

import numpy as np
import polars as pl
from scipy import stats

MARGEN = ["margen_base", "d_libre_uso", "d_libre_min", "d_vuelve", "d_descanso", "atras_l", "atras_v", "playoffs"]
TOTAL = ["total_base", "s_libre_uso", "s_libre_min", "s_vuelve", "atras_l", "atras_v", "playoffs"]


def variables(fuerza: pl.DataFrame, panel: pl.DataFrame, partidos: pl.DataFrame) -> pl.DataFrame:
    """`partidos`: partido_id, temporada, fecha, playoffs, local_id, visita_id (jugados y futuros)."""
    bajas = panel.group_by("partido_id", "equipo_id").agg(pl.sum("libre_uso", "libre_min", "vuelve_min"))
    largo = pl.concat(
        [partidos.select("partido_id", "temporada", "fecha", pl.col(c).alias("equipo_id")) for c in ("local_id", "visita_id")]
    )
    descanso = largo.with_columns(
        (pl.col("fecha") - pl.col("fecha").shift(1).over("equipo_id", "temporada", order_by=["fecha", "partido_id"]))
        .dt.total_days()
        .fill_null(4)
        .clip(1, 4)
        .alias("descanso")
    ).drop("temporada", "fecha")
    equipo = descanso.join(bajas, on=["partido_id", "equipo_id"], how="left").fill_null(0)
    t = partidos.select("partido_id", "temporada", "fecha", pl.col("playoffs").cast(pl.Int8), "local_id", "visita_id")
    for lado in ("l", "v"):
        llave = "local_id" if lado == "l" else "visita_id"
        t = t.join(
            equipo.rename({c: f"{c}_{lado}" for c in ("descanso", "libre_uso", "libre_min", "vuelve_min")}),
            left_on=["partido_id", llave],
            right_on=["partido_id", "equipo_id"],
            how="left",
        )
    return t.join(fuerza.drop("local_id", "visita_id"), on="partido_id").with_columns(
        (pl.col("libre_uso_l") - pl.col("libre_uso_v")).alias("d_libre_uso"),
        (pl.col("libre_min_l") - pl.col("libre_min_v")).alias("d_libre_min"),
        (pl.col("vuelve_min_l") - pl.col("vuelve_min_v")).alias("d_vuelve"),
        (pl.col("descanso_l") - pl.col("descanso_v")).alias("d_descanso"),
        (pl.col("libre_uso_l") + pl.col("libre_uso_v")).alias("s_libre_uso"),
        (pl.col("libre_min_l") + pl.col("libre_min_v")).alias("s_libre_min"),
        (pl.col("vuelve_min_l") + pl.col("vuelve_min_v")).alias("s_vuelve"),
        (pl.col("descanso_l") == 1).cast(pl.Int8).alias("atras_l"),
        (pl.col("descanso_v") == 1).cast(pl.Int8).alias("atras_v"),
    )


def prob_mayor(umbral: float, media: float, sigma: float) -> float:
    """P(X > umbral) para margen o total, que son enteros. Si el umbral es entero, el empate se devuelve."""
    if umbral != int(umbral):
        return float(stats.norm.sf((umbral - media) / sigma))
    arriba = stats.norm.sf((umbral + 0.5 - media) / sigma)
    abajo = stats.norm.cdf((umbral - 0.5 - media) / sigma)
    return float(arriba / (arriba + abajo))


@dataclass
class Lineal:
    """Regresión ridge con variables estandarizadas, guardable como números."""

    media: list[float]
    escala: list[float]
    coef: list[float]
    corte: float

    @classmethod
    def ajustar(cls, x: np.ndarray, y: np.ndarray, pena: float = 30.0) -> "Lineal":
        media, escala = x.mean(axis=0), x.std(axis=0)
        escala = np.where(escala > 1e-9, escala, 1.0)
        z = (x - media) / escala
        coef = np.linalg.solve(z.T @ z + pena * np.eye(x.shape[1]), z.T @ (y - y.mean()))
        return cls(media.tolist(), escala.tolist(), coef.tolist(), float(y.mean()))

    def predecir(self, x: np.ndarray) -> np.ndarray:
        return (x - np.array(self.media)) / np.array(self.escala) @ np.array(self.coef) + self.corte


@dataclass
class ModeloPartido:
    margen: Lineal
    total: Lineal
    sigma_margen: float
    sigma_total: float

    @classmethod
    def entrenar(cls, t: pl.DataFrame) -> "ModeloPartido":
        """`t`: variables más las columnas reales `margen` y `total`."""
        xm, xt = t.select(MARGEN).to_numpy().astype(float), t.select(TOTAL).to_numpy().astype(float)
        margen, total = Lineal.ajustar(xm, t["margen"].to_numpy()), Lineal.ajustar(xt, t["total"].to_numpy())
        return cls(
            margen,
            total,
            float((t["margen"].to_numpy() - margen.predecir(xm)).std()),
            float((t["total"].to_numpy() - total.predecir(xt)).std()),
        )

    @classmethod
    def desde(cls, d: dict) -> "ModeloPartido":
        return cls(Lineal(**d["margen"]), Lineal(**d["total"]), d["sigma_margen"], d["sigma_total"])

    def proyectar(self, t: pl.DataFrame) -> pl.DataFrame:
        margen = self.margen.predecir(t.select(MARGEN).to_numpy().astype(float))
        total = self.total.predecir(t.select(TOTAL).to_numpy().astype(float))
        return t.with_columns(
            pl.Series("mu_margen", margen),
            pl.Series("mu_total", total),
            pl.Series("prob_local", stats.norm.cdf(margen / self.sigma_margen)),
        )
