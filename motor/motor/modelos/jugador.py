"""Modelo de minutos y un modelo de conteo por estadística."""

import os
from dataclasses import dataclass, field

import lightgbm as lgb
import numpy as np
import polars as pl

from motor.config import BASE, COMBINADAS, ESTADISTICAS
from motor.modelos import distribucion
from motor.variables.construir import VARIABLES_MINUTOS, grupo_de, variables_de

MIN_JUEGOS = 5
MIN_PROYECTADOS = 12.0  # Por debajo, ninguna casa ofrece líneas.
MIN_ROL = 20.0
HILOS = int(os.environ.get("OMP_NUM_THREADS", 2))
P_MINUTOS = {
    "objective": "regression_l2",
    "learning_rate": 0.04,
    "num_leaves": 31,
    "min_data_in_leaf": 200,
    "feature_fraction": 0.7,
    "bagging_fraction": 0.8,
    "bagging_freq": 1,
    "lambda_l2": 5.0,
}
P_CONTEO = {
    "objective": "poisson",
    "learning_rate": 0.03,
    "num_leaves": 15,
    "min_data_in_leaf": 400,
    "feature_fraction": 0.6,
    "bagging_fraction": 0.8,
    "bagging_freq": 1,
    "lambda_l2": 20.0,
}
RONDAS_MINUTOS = 350
RONDAS_CONTEO = {"pts": 260, "reb": 260, "ast": 260, "fg3": 200, "stl": 140, "blk": 180, "tov": 160}


def _matriz(filas: pl.DataFrame, columnas: list[str]) -> np.ndarray:
    return filas.select(pl.col(columnas).cast(pl.Float32)).to_numpy()


def _entrenar(parametros, x, y, rondas, nombres, inicio=None, peso=None) -> lgb.Booster:
    datos = lgb.Dataset(x, y, weight=peso, init_score=inicio, feature_name=nombres, free_raw_data=True)
    return lgb.train({**parametros, "verbosity": -1, "num_threads": HILOS, "seed": 7}, datos, rondas)


def _peso(filas: pl.DataFrame) -> np.ndarray:
    """Las temporadas viejas pesan menos: el juego cambia."""
    t = filas["temporada"].to_numpy()
    return 0.85 ** (t.max() - t)


def con_minutos(filas: pl.DataFrame, minutos: np.ndarray) -> pl.DataFrame:
    return filas.with_columns(pl.Series("min_proy", np.clip(minutos, 2, 44))).with_columns(
        (pl.col("min_proy") / pl.col("min_l").clip(3)).alias("min_rel"),
        *((pl.col(f"tasa_{s}") * pl.col("min_proy")).alias(f"base_{s}") for s in BASE),
    )


@dataclass
class ModeloJugador:
    minutos: lgb.Booster
    conteo: dict[str, lgb.Booster]
    dispersion: dict[str, list[float]] = field(default_factory=dict)
    sesgo: dict[str, float] = field(default_factory=dict)
    dispersion_simple: dict[str, list[float]] = field(default_factory=dict)

    @classmethod
    def entrenar(cls, filas: pl.DataFrame) -> "ModeloJugador":
        """`filas`: solo partidos jugados. Los minutos que ve cada modelo de conteo son fuera de muestra."""
        filas = filas.filter(pl.col("juegos_total") >= MIN_JUEGOS)
        x, y, peso = _matriz(filas, VARIABLES_MINUTOS), filas["min"].to_numpy(), _peso(filas)
        pliegue = filas["partido_id"].hash(3).to_numpy() % 4
        fuera = np.empty(filas.height)
        for k in range(4):
            dentro = pliegue != k
            parcial = _entrenar(P_MINUTOS, x[dentro], y[dentro], RONDAS_MINUTOS, VARIABLES_MINUTOS, None, peso[dentro])
            fuera[~dentro] = parcial.predict(x[~dentro], num_threads=HILOS)
        minutos = _entrenar(P_MINUTOS, x, y, RONDAS_MINUTOS, VARIABLES_MINUTOS, None, peso)

        filas = con_minutos(filas, fuera)
        conteo = {}
        for s in BASE:
            columnas = variables_de(s)
            conteo[s] = _entrenar(
                P_CONTEO,
                _matriz(filas, columnas),
                filas[s].to_numpy(),
                RONDAS_CONTEO[s],
                columnas,
                np.log(filas[f"base_{s}"].to_numpy()),
                peso,
            )
        return cls(minutos, conteo)

    def proyectar(self, filas: pl.DataFrame) -> pl.DataFrame:
        """Agrega min_proy y la media `mu_*` de cada estadística, simple y combinada."""
        minutos = self.minutos.predict(_matriz(filas, VARIABLES_MINUTOS), num_threads=HILOS)
        filas = con_minutos(filas, minutos)
        medias = {
            f"mu_{s}": filas[f"base_{s}"].to_numpy()
            / self.sesgo.get(s, 1.0)
            * np.exp(self.conteo[s].predict(_matriz(filas, variables_de(s)), raw_score=True, num_threads=HILOS))
            for s in BASE
        }
        filas = filas.with_columns(*(pl.Series(k, v) for k, v in medias.items()))
        return filas.with_columns(
            *(pl.sum_horizontal(f"mu_{p}" for p in partes).alias(f"mu_{c}") for c, partes in COMBINADAS.items())
        )

    def calibrar(self, proyectadas: pl.DataFrame) -> None:
        """Con proyecciones fuera de muestra: dentro de muestra la dispersión saldría corta.

        La mitad del sesgo medido se corrige; la otra mitad suele ser propia de cada temporada.
        """
        con_rol = proyectadas.filter(pl.col("min_proy") >= MIN_PROYECTADOS)
        titulares = con_rol.filter(pl.col("min_proy") >= MIN_ROL)
        self.sesgo = {s: float((1 + con_rol[f"mu_{s}"].mean() / con_rol[s].mean()) / 2) for s in BASE}
        for s in ESTADISTICAS:
            y, minutos = real(con_rol, s), con_rol["min_proy"]
            self.dispersion[s] = distribucion.ajustar(y, con_rol[f"mu_{s}"], minutos)
            self.dispersion_simple[s] = distribucion.ajustar(y, linea_base(con_rol, s), minutos)
            linea = distribucion.linea_equilibrada(self.pmf_simple(titulares, s))
            self.dispersion[s][3] = distribucion.medir_desplazamiento(self.pmf(titulares, s), real(titulares, s), linea)

    def pmf(self, filas: pl.DataFrame, s: str) -> np.ndarray:
        return distribucion.pmf(s, filas[f"mu_{s}"], filas["min_proy"], self.dispersion[s])

    def pmf_simple(self, filas: pl.DataFrame, s: str) -> np.ndarray:
        """Distribución del método simple. Es el rival a vencer en la validación."""
        return distribucion.pmf(s, linea_base(filas, s), filas["min_proy"], self.dispersion_simple[s])

    def linea_estimada(self, filas: pl.DataFrame, s: str) -> np.ndarray:
        """Dónde pondría la línea una casa: a medio camino entre el método simple y este modelo.

        No es una cuota real. Usar solo el método simple inventaría ventajas que ninguna casa ofrece.
        """
        media = np.sqrt(linea_base(filas, s) * filas[f"mu_{s}"].to_numpy())
        tabla = distribucion.pmf(s, media, filas["min_proy"], self.dispersion[s])
        return distribucion.linea_equilibrada(tabla)

    def explicar(self, filas: pl.DataFrame, s: str) -> list[dict[str, float]]:
        """Efecto multiplicativo de cada grupo de variables sobre la media (SHAP en escala log)."""
        columnas = variables_de(s)
        aportes = self.conteo[s].predict(_matriz(filas, columnas), pred_contrib=True, num_threads=HILOS)[:, :-1]
        grupos: dict[str, np.ndarray] = {}
        for i, c in enumerate(columnas):
            grupos[grupo_de(c)] = grupos.get(grupo_de(c), 0) + aportes[:, i]
        # Jugar más o menos minutos que de costumbre ya viene en la base, no en los árboles.
        grupos["minutos"] = grupos.get("minutos", 0) + np.log(filas["min_rel"].to_numpy())
        return [{g: float(np.exp(v[i])) for g, v in grupos.items()} for i in range(filas.height)]


def real(filas: pl.DataFrame, s: str) -> np.ndarray:
    if s in COMBINADAS:
        return filas.select(pl.sum_horizontal(COMBINADAS[s])).to_series().to_numpy()
    return filas[s].to_numpy()


def linea_base(filas: pl.DataFrame, s: str) -> np.ndarray:
    """Método multiplicativo de Excel LADZ: promedio x minutos x ritmo x rival.

    Ritmo y rival van amortiguados (raíz): enteros exageran y empeoran el error en todas las estadísticas.
    """
    partes = COMBINADAS.get(s, (s,))
    habituales = 0.5 * filas["min_temp"].fill_null(filas["min_l"]) + 0.5 * filas["min_10"].fill_null(filas["min_l"])
    cambio_minutos = (filas["min_proy"] / habituales).clip(0.6, 1.5).to_numpy()
    total = sum(
        (filas[f"{p}_temp"].fill_null(filas[f"base_{p}"]) * 0.5 + filas[f"{p}_10"].fill_null(filas[f"base_{p}"]) * 0.5).to_numpy()
        * cambio_minutos
        * np.sqrt(filas["ritmo_rel"].to_numpy() * filas[f"riv_t_{p}"].to_numpy())
        for p in partes
    )
    return np.maximum(total, 0.05)
