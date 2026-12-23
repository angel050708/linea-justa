"""Quién está disponible y cuánta carga deja libre cada baja."""

import polars as pl

VENTANA = 10
ESTADO_NORMAL = "disponible"
# Se reemplazan con las frecuencias medidas en el histórico (ver medir_probabilidades).
PROB_JUGAR = {"fuera": 0.0, "improbable": 0.08, "dudoso": 0.55, "probable": 0.88, "disponible": 1.0}
CARGA = ("min", "uso", "ast", "reb")


def candidatos(jugadores: pl.DataFrame, partidos_equipo: pl.DataFrame, plantel: pl.DataFrame | None = None) -> pl.DataFrame:
    """Para cada equipo y partido: quienes aparecieron en sus últimos 10 y cuántos de esos jugaron.

    `plantel` (jugador_id, equipo_id): plantilla de hoy. En partidos futuros saca a traspasados y despedidos.
    """
    orden = partidos_equipo.sort("fecha", "partido_id").with_columns(
        # Se numeran solo los jugados: dos partidos futuros seguidos miran los mismos 10 últimos reales.
        (pl.col("jugado").cum_sum() - pl.col("jugado")).cast(pl.Int64).over("temporada", "equipo_id").alias("n")
    )
    filas = jugadores.select("partido_id", "equipo_id", "jugador_id", "posicion", "jugo").join(
        orden.select("partido_id", "equipo_id", "temporada", "n"), on=["partido_id", "equipo_id"]
    )
    ventana = (
        filas.with_columns(pl.int_ranges(pl.col("n") + 1, pl.col("n") + 1 + VENTANA).alias("destino"))
        .explode("destino")
        .group_by("temporada", "equipo_id", "destino", "jugador_id")
        .agg(pl.col("jugo").sum().alias("jugados"), pl.last("posicion"))
    )
    destino = orden.select("temporada", "equipo_id", "partido_id", "fecha", pl.col("n").alias("destino"))
    panel = ventana.join(destino, on=["temporada", "equipo_id", "destino"]).with_columns(
        (pl.col("jugados") / pl.min_horizontal(pl.col("destino"), VENTANA)).alias("presencia")
    )
    # Fuera los que ya cambiaron de equipo antes de ese partido.
    ultimo = (
        jugadores.select("jugador_id", "fecha", pl.col("equipo_id").alias("ultimo_equipo"))
        .unique(["jugador_id", "fecha"], keep="last")
        .sort("fecha")
    )
    if plantel is not None:
        futuros = partidos_equipo.filter(~pl.col("jugado")).select("partido_id").unique()
        es_futuro = pl.col("partido_id").is_in(futuros["partido_id"].implode())
        siguen = panel.filter(es_futuro).join(plantel, on=["jugador_id", "equipo_id"], how="semi")
        panel = pl.concat([panel.filter(~es_futuro), siguen])
    return (
        panel.sort("fecha")
        .join_asof(ultimo, on="fecha", by="jugador_id", strategy="backward", allow_exact_matches=False, check_sortedness=False)
        .filter(pl.col("ultimo_equipo") == pl.col("equipo_id"))
        .select("partido_id", "fecha", "equipo_id", "jugador_id", "posicion", "presencia")
    )


def con_estado(panel: pl.DataFrame, estados: pl.DataFrame, prob: dict[str, float] = PROB_JUGAR) -> pl.DataFrame:
    return (
        panel.join(estados.select("fecha", "jugador_id", "estado"), on=["fecha", "jugador_id"], how="left")
        .with_columns(pl.col("estado").fill_null(ESTADO_NORMAL))
        .with_columns(pl.col("estado").replace_strict(prob, return_dtype=pl.Float64).alias("prob_jugar"))
    )


def medir_probabilidades(panel: pl.DataFrame, jugadores: pl.DataFrame) -> dict[str, float]:
    """Frecuencia real con que juega cada estado, solo entre jugadores con rol."""
    medido = (
        panel.filter(pl.col("presencia") > 0)
        .join(jugadores.select("partido_id", "jugador_id", "jugo"), on=["partido_id", "jugador_id"], how="left")
        .group_by("estado")
        .agg(pl.col("jugo").fill_null(False).mean().alias("p"), pl.len().alias("n"))
    )
    tabla = {f["estado"]: f["p"] for f in medido.iter_rows(named=True) if f["n"] >= 200}
    # "disponible" sin reporte incluye suplentes que el entrenador no usa: eso no es una baja.
    return PROB_JUGAR | {k: round(v, 3) for k, v in tabla.items() if k != ESTADO_NORMAL}


def cargas(panel: pl.DataFrame, estado_jugador: pl.DataFrame) -> pl.DataFrame:
    """Agrega la carga esperada de cada candidato: lo que deja libre y lo que vuelve a ocupar.

    Una baja larga no cuenta: sus compañeros ya llevan partidos cubriéndola (presencia ~ 0).
    """
    con_carga = (
        panel.sort("fecha")
        .join_asof(
            estado_jugador.sort("fecha"),
            on="fecha",
            by="jugador_id",
            strategy="backward",
            allow_exact_matches=False,
            check_sortedness=False,
        )
        .with_columns(pl.col(*(f"carga_{c}" for c in CARGA)).fill_null(0))
    )
    return repartir(con_carga)


def repartir(panel: pl.DataFrame) -> pl.DataFrame:
    falta = (1 - pl.col("prob_jugar")) * pl.col("presencia")
    vuelve = pl.col("prob_jugar") * (1 - pl.col("presencia")) * (pl.col("estado") != ESTADO_NORMAL)
    return panel.with_columns(
        *((falta * pl.col(f"carga_{c}")).alias(f"libre_{c}") for c in CARGA),
        (vuelve * pl.col("carga_min")).alias("vuelve_min"),
    )


def libres_para(objetivo: pl.DataFrame, panel: pl.DataFrame) -> pl.DataFrame:
    """Suma, para cada jugador, lo que dejan libre sus compañeros (sin contarse a sí mismo)."""
    columnas = [f"libre_{c}" for c in CARGA] + ["vuelve_min"]
    equipo = panel.group_by("partido_id", "equipo_id").agg(pl.sum(*columnas))
    puesto = panel.group_by("partido_id", "equipo_id", "posicion").agg(pl.col("libre_min").sum().alias("libre_min_pos"))
    propio = panel.select(
        "partido_id", "jugador_id", "presencia", "estado", "prob_jugar", *(pl.col(c).alias(f"yo_{c}") for c in columnas)
    )
    return (
        objetivo.join(equipo, on=["partido_id", "equipo_id"], how="left")
        .join(puesto, on=["partido_id", "equipo_id", "posicion"], how="left")
        .join(propio, on=["partido_id", "jugador_id"], how="left")
        .with_columns(
            pl.col("estado").fill_null(ESTADO_NORMAL),
            pl.col("prob_jugar").fill_null(1.0),
            pl.col("presencia").fill_null(0.0),
        )
        .with_columns(
            *((pl.col(c).fill_null(0) - pl.col(f"yo_{c}").fill_null(0)).alias(c) for c in columnas),
            (pl.col("libre_min_pos").fill_null(0) - pl.col("yo_libre_min").fill_null(0)).alias("libre_min_pos"),
        )
        .drop([f"yo_{c}" for c in columnas])
    )
