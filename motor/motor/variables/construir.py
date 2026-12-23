"""Matriz de variables por jugador y partido.

Regla única: toda variable usa solo partidos anteriores. Los partidos por jugar entran como filas con
estadísticas nulas, así el entrenamiento y la proyección diaria pasan por el mismo código.
"""

import polars as pl

from motor.config import BASE
from motor.variables import fuerza as fuerza_equipos
from motor.variables import plantilla

RITMOS = {"c": 6, "l": 40}  # vida media en partidos: corta y larga
MIN_PRIOR = {"pts": 120, "reb": 150, "ast": 150, "fg3": 300, "stl": 600, "blk": 450, "tov": 250}
PRIOR_RIVAL = 250.0  # minutos esperados con los que se contrae lo que concede cada defensa
PRIOR_HISTORIAL = 150.0
EXTRAS = ("fga", "fg3a", "fta", "uso", "oreb")

VARIABLES_MINUTOS = [
    "min_c",
    "min_l",
    "min_5",
    "min_ult",
    "min_desv",
    "min_temp",
    "titular_5",
    "titular_ult",
    "juegos_temp",
    "descanso",
    "juegos_7d",
    "presencia",
    "prob_jugar",
    "libre_min",
    "libre_min_pos",
    "vuelve_min",
    "paliza",
    "margen_eq",
    "es_local",
    "playoffs",
    "pos_g",
    "pos_c",
    "faltas_l",
    "perdidos",
]
COMUNES = [
    "min_proy",
    "min_rel",
    "descanso",
    "es_local",
    "playoffs",
    "pos_g",
    "pos_c",
    "ritmo_rel",
    "efi_rel",
    "def_rival",
    "paliza",
    "margen_eq",
    "libre_min",
    "libre_uso",
    "libre_ast",
    "libre_reb",
    "libre_min_pos",
    "vuelve_min",
    "titular_5",
    "juegos_temp",
    "fga_rel",
    "fg3a_rel",
    "fta_rel",
    "uso_l",
    "uso_rel",
    "oreb_l",
    "perdidos",
]


def variables_de(estadistica: str) -> list[str]:
    propias = [
        f"tasa_{estadistica}",
        f"rel_{estadistica}",
        f"riv_{estadistica}",
        f"riv_t_{estadistica}",
        f"hist_{estadistica}",
        f"base_{estadistica}",
    ]
    return propias + COMUNES


# Grupos con los que se explica cada proyección en la web.
def grupo_de(variable: str) -> str:
    if variable.startswith(("riv_", "def_rival")):
        return "rival"
    if variable.startswith("hist_"):
        return "historial"
    if variable.startswith(("libre_", "vuelve_")):
        return "bajas"
    if variable.startswith(("ritmo", "efi")):
        return "ritmo"
    if variable.startswith(("min_", "titular", "base_")):
        return "minutos"
    if variable.startswith(("tasa_", "rel_", "fga", "fg3a", "fta", "uso", "oreb")):
        return "forma"
    return "contexto"


def _media_movil(columna: str, vida: int) -> pl.Expr:
    return (
        pl.col(columna)
        .ewm_mean(half_life=vida, ignore_nulls=True)
        .forward_fill()
        .over("jugador_id", order_by=["fecha", "partido_id"])
    )


def _de_jugados(expr: pl.Expr) -> pl.Expr:
    """Valor de la ventana en el último partido jugado: una fila futura no debe ocupar lugar en ella."""
    return pl.when(pl.col("min").is_not_null()).then(expr).forward_fill()


def _previa(expr: pl.Expr) -> pl.Expr:
    return expr.shift(1).over("jugador_id", order_by=["fecha", "partido_id"])


def _historial_propio(filas: pl.DataFrame) -> pl.DataFrame:
    """Medias móviles del jugador tras cada partido (`post_`) y antes de él."""
    acumuladas = [*BASE, *EXTRAS]
    con_post = filas.with_columns(
        *(_media_movil(c, v).alias(f"post_{c}_{r}") for r, v in RITMOS.items() for c in ["min", "pf", *acumuladas])
    )
    orden = {"order_by": ["fecha", "partido_id"]}
    return con_post.with_columns(
        *(_previa(pl.col(f"post_{c}_{r}")).alias(f"ant_{c}_{r}") for r in RITMOS for c in ["min", "pf", *acumuladas]),
        _previa(_de_jugados(pl.col("min").rolling_mean(5, min_samples=1))).alias("min_5"),
        _previa(_de_jugados(pl.col("min").rolling_std(10, min_samples=3))).alias("min_desv"),
        _previa(pl.col("min").forward_fill()).alias("min_ult"),
        _previa(_de_jugados(pl.col("titular").cast(pl.Float64).rolling_mean(5, min_samples=1))).alias("titular_5"),
        _previa(pl.col("titular").cast(pl.Float64).forward_fill()).alias("titular_ult"),
        (pl.col("fecha") - _previa(pl.col("fecha"))).dt.total_days().clip(0, 30).alias("descanso"),
        pl.col("min").is_not_null().cum_sum().shift(1).over("jugador_id", "temporada", **orden).fill_null(0).alias("juegos_temp"),
        *(
            (
                pl.col(c).cum_sum().forward_fill().shift(1).over("jugador_id", "temporada", **orden)
                / pl.col("min").is_not_null().cum_sum().shift(1).over("jugador_id", "temporada", **orden)
            ).alias(f"{c}_temp")
            for c in ["min", *BASE]
        ),
        *(_previa(_de_jugados(pl.col(c).rolling_mean(10, min_samples=1))).alias(f"{c}_10") for c in ["min", *BASE]),
    )


def _tasas(filas: pl.DataFrame) -> pl.DataFrame:
    """Producción por minuto a largo plazo, contraída hacia la media de su posición."""
    por_puesto = (
        filas.filter(pl.col("min").is_not_null())
        .group_by("temporada", "posicion")
        .agg(*((pl.col(c).sum() / pl.col("min").sum()).alias(f"liga_{c}") for c in BASE))
        .with_columns((pl.col("temporada") + 1).alias("temporada"))
    )  # la media usada es la de la temporada anterior
    primera = por_puesto.filter(pl.col("temporada") == pl.col("temporada").min()).with_columns(pl.col("temporada") - 1)
    muestra = pl.min_horizontal(pl.col("juegos_total"), 58) * pl.col("ant_min_l").fill_null(0)
    return (
        filas.with_columns(
            pl.col("min")
            .is_not_null()
            .cum_sum()
            .shift(1)
            .over("jugador_id", order_by=["fecha", "partido_id"])
            .fill_null(0)
            .alias("juegos_total")
        )
        .join(pl.concat([primera, por_puesto]), on=["temporada", "posicion"], how="left")
        .with_columns(
            *(
                (
                    (
                        pl.col(f"ant_{c}_l").fill_null(0) / pl.col("ant_min_l").fill_null(1) * muestra
                        + MIN_PRIOR[c] * pl.col(f"liga_{c}")
                    )
                    / (muestra + MIN_PRIOR[c])
                ).alias(f"tasa_{c}")
                for c in BASE
            )
        )
    )


def _defensas(filas: pl.DataFrame, partidos_equipo: pl.DataFrame) -> pl.DataFrame:
    """Cuánto concede cada equipo a cada posición frente a lo que esos rivales suelen producir."""
    concedido = (
        filas.filter(pl.col("min").is_not_null())
        .group_by("temporada", "partido_id", "fecha", pl.col("rival_id").alias("defensor"), "posicion")
        .agg(
            *(pl.col(c).sum().alias(f"real_{c}") for c in BASE),
            *((pl.col(f"tasa_{c}") * pl.col("min")).sum().alias(f"esp_{c}") for c in BASE),
        )
    )
    liga = filas.select("temporada", "posicion", *(f"liga_{c}" for c in BASE)).unique(["temporada", "posicion"])
    rejilla = partidos_equipo.select("temporada", "partido_id", "fecha", "jugado", pl.col("equipo_id").alias("defensor")).join(
        pl.DataFrame({"posicion": ["G", "F", "C"]}), how="cross"
    )
    orden = {"order_by": ["fecha", "partido_id"]}
    llave = ("temporada", "defensor", "posicion")

    def indice(c: str, reciente: bool) -> pl.Expr:
        def acumula(col: str) -> pl.Expr:
            e = pl.col(col).fill_null(0)
            e = e.rolling_sum(15, min_samples=1) if reciente else e.cum_sum()
            e = pl.when(pl.col("jugado")).then(e).forward_fill()
            return e.shift(1).over(*llave, **orden).fill_null(0)

        k = PRIOR_RIVAL * pl.col(f"liga_{c}")
        return (acumula(f"real_{c}") + k) / (acumula(f"esp_{c}") + k)

    return (
        rejilla.join(concedido, on=["temporada", "partido_id", "fecha", "defensor", "posicion"], how="left")
        .join(liga, on=["temporada", "posicion"], how="left")
        .select(
            "partido_id",
            pl.col("defensor").alias("rival_id"),
            "posicion",
            *(indice(c, True).alias(f"riv_{c}") for c in BASE),
            *(indice(c, False).alias(f"riv_t_{c}") for c in BASE),
        )
    )


def _historial_rival(filas: pl.DataFrame) -> pl.DataFrame:
    """Rendimiento previo del jugador contra ese rival, relativo a su nivel de entonces."""
    llave = {"partition_by": ["jugador_id", "rival_id"], "order_by": ["fecha", "partido_id"]}

    def previa(e: pl.Expr) -> pl.Expr:
        return e.fill_null(0).cum_sum().shift(1).over(**llave).fill_null(0)

    return filas.with_columns(
        *(
            (
                (previa(pl.col(c)) + PRIOR_HISTORIAL * pl.col(f"liga_{c}"))
                / (previa(pl.col(f"tasa_{c}") * pl.col("min")) + PRIOR_HISTORIAL * pl.col(f"liga_{c}"))
            ).alias(f"hist_{c}")
            for c in BASE
        )
    )


def _juegos_en_7_dias(filas: pl.DataFrame) -> pl.DataFrame:
    base = filas.select("jugador_id", "partido_id", "fecha")
    cuenta = (
        base.sort("fecha")
        .rolling("fecha", period="7d", closed="left", group_by="jugador_id")
        .agg(pl.len().alias("juegos_7d"))
        .unique(["jugador_id", "fecha"])
    )
    return filas.join(cuenta, on=["jugador_id", "fecha"], how="left")


def construir(
    jugadores: pl.DataFrame,
    equipos: pl.DataFrame,
    estados: pl.DataFrame,
    futuros: pl.DataFrame | None = None,
    prob_jugar: dict[str, float] | None = None,
    plantel: pl.DataFrame | None = None,
) -> tuple[pl.DataFrame, pl.DataFrame, pl.DataFrame]:
    """Devuelve (filas con variables, fuerza por partido, panel de plantilla).

    `futuros`: partidos por jugar con partido_id, temporada, playoffs, fecha, inicio, local_id, visita_id.
    """
    partidos_equipo = equipos.select(
        "partido_id", "temporada", "playoffs", "fecha", "inicio", "equipo_id", "rival_id", "es_local"
    ).with_columns(pl.lit(True).alias("jugado"))
    if futuros is not None and futuros.height:
        partidos_equipo = pl.concat(
            [partidos_equipo, _dos_filas(futuros).with_columns(pl.lit(False).alias("jugado"))], how="diagonal_relaxed"
        )

    panel = plantilla.candidatos(jugadores, partidos_equipo, plantel)
    panel = plantilla.con_estado(panel, estados, prob_jugar or plantilla.PROB_JUGAR)

    jugadas = jugadores.filter("jugo").join(equipos.select("partido_id", "equipo_id"), on=["partido_id", "equipo_id"], how="semi")
    if futuros is not None and futuros.height:
        jugadas = pl.concat([jugadas, _filas_futuras(panel, futuros, jugadores)], how="diagonal_relaxed")
    jugadas = jugadas.with_columns((pl.col("fga") + 0.44 * pl.col("fta") + pl.col("tov")).alias("uso"))

    filas = _tasas(_historial_propio(jugadas))
    estado_jugador = (
        filas.filter(pl.col("min").is_not_null())
        .select(
            "jugador_id",
            "fecha",
            *(pl.col(f"post_{c}_c").alias(f"carga_{c}") for c in plantilla.CARGA),
        )
        .unique(["jugador_id", "fecha"], keep="last")
    )
    panel = plantilla.cargas(panel, estado_jugador)

    fuerza = fuerza_equipos.calcular(equipos, futuros)
    filas = (
        _historial_rival(_juegos_en_7_dias(filas))
        .join(_defensas(filas, partidos_equipo), on=["partido_id", "rival_id", "posicion"], how="left")
        .join(fuerza_equipos.por_equipo(fuerza), on=["partido_id", "equipo_id"], how="left")
    )
    return con_bajas(filas, panel).sort("fecha", "partido_id", "jugador_id"), fuerza, panel


def con_bajas(filas: pl.DataFrame, panel: pl.DataFrame) -> pl.DataFrame:
    """Lo único que cambia al mover una baja. Sirve también para recalcular escenarios."""
    sobran = [c for c in filas.columns if c.startswith(("libre_", "vuelve_"))]
    sobran += [c for c in ("presencia", "estado", "prob_jugar") if c in filas.columns]
    return _derivadas(plantilla.libres_para(filas.drop(sobran), panel))


def _dos_filas(futuros: pl.DataFrame) -> pl.DataFrame:
    comunes = ["partido_id", "temporada", "playoffs", "fecha", "inicio"]
    return pl.concat(
        [
            futuros.select(*comunes, pl.col(a).alias("equipo_id"), pl.col(b).alias("rival_id"), pl.lit(local).alias("es_local"))
            for a, b, local in (("local_id", "visita_id", True), ("visita_id", "local_id", False))
        ]
    )


def _filas_futuras(panel: pl.DataFrame, futuros: pl.DataFrame, jugadores: pl.DataFrame) -> pl.DataFrame:
    nombres = jugadores.sort("fecha").group_by("jugador_id").agg(pl.last("nombre"))
    return (
        panel.filter(pl.col("partido_id").is_in(futuros["partido_id"].implode()) & (pl.col("presencia") > 0))
        .select("partido_id", "equipo_id", "jugador_id", "posicion")
        .join(_dos_filas(futuros), on=["partido_id", "equipo_id"])
        .join(nombres, on="jugador_id")
    )


def _derivadas(filas: pl.DataFrame) -> pl.DataFrame:
    def relativa(c: str) -> pl.Expr:
        corta = pl.col(f"ant_{c}_c") / pl.col("ant_min_c")
        larga = pl.col(f"ant_{c}_l") / pl.col("ant_min_l")
        return (
            ((corta + 0.02) / (larga + 0.02)).clip(0.2, 5).alias(f"{'rel_' if c in BASE else ''}{c}{'' if c in BASE else '_rel'}")
        )

    return filas.with_columns(
        pl.col("ant_min_c").alias("min_c"),
        pl.col("ant_min_l").alias("min_l"),
        (pl.col("ant_pf_l") / pl.col("ant_min_l")).alias("faltas_l"),
        (pl.col("ant_uso_l") / pl.col("ant_min_l")).alias("uso_l"),
        (pl.col("ant_oreb_l") / pl.col("ant_min_l")).alias("oreb_l"),
        *(relativa(c) for c in [*BASE, "fga", "fg3a", "fta", "uso"]),
        (pl.col("posicion") == "G").cast(pl.Int8).alias("pos_g"),
        (pl.col("posicion") == "C").cast(pl.Int8).alias("pos_c"),
        pl.col("es_local", "playoffs").cast(pl.Int8),
        (1 - pl.col("presencia")).alias("perdidos"),
        pl.col("juegos_7d").fill_null(0),
    )
