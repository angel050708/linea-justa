"""Convierte los archivos crudos en tablas propias, con nombres y tipos estables."""

import re
import unicodedata
from datetime import time

import polars as pl

EQUIPOS_NBA = tuple(range(1, 31))
HORA_CORTE = time(0, 0)  # La publicación de cada mañana trae reportes hasta la medianoche (hora del Este).
ESTADOS = {
    "Out": "fuera",
    "Doubtful": "improbable",
    "Questionable": "dudoso",
    "Probable": "probable",
    "Available": "disponible",
    "Suspension": "fuera",
    "Day-To-Day": "dudoso",
}
GRUPO = {"PG": "G", "SG": "G", "G": "G", "SF": "F", "PF": "F", "F": "F", "C": "C"}
SUFIJOS = re.compile(r"\b(jr|sr|ii|iii|iv|v)$")


def clave_nombre(nombre: str) -> str:
    """'Dončić, Luka' y 'Luka Doncic' dan la misma clave."""
    if "," in nombre:
        apellido, _, pila = nombre.partition(",")
        nombre = f"{pila} {apellido}"
    plano = unicodedata.normalize("NFKD", nombre).encode("ascii", "ignore").decode().lower()
    plano = re.sub(r"[^a-z ]", "", plano.replace("-", " ")).strip()
    return re.sub(r"\s+", " ", SUFIJOS.sub("", plano).strip())


def jugadores_partido(crudo: pl.DataFrame) -> pl.DataFrame:
    """Una fila por jugador y partido, haya jugado o no."""
    return (
        crudo.filter(pl.col("team_id").is_in(EQUIPOS_NBA) & pl.col("opponent_team_id").is_in(EQUIPOS_NBA))
        .filter(pl.col("athlete_id").is_not_null())
        .select(
            pl.col("game_id").cast(pl.Int64).alias("partido_id"),
            pl.col("season").cast(pl.Int32).alias("temporada"),
            (pl.col("season_type") != 2).alias("playoffs"),
            pl.col("game_date").alias("fecha"),
            pl.col("game_date_time").dt.convert_time_zone("UTC").alias("inicio"),
            pl.col("athlete_id").cast(pl.Int32).alias("jugador_id"),
            pl.col("athlete_display_name").alias("nombre"),
            pl.col("athlete_position_abbreviation").replace_strict(GRUPO, default="F").alias("posicion"),
            pl.col("team_id").cast(pl.Int32).alias("equipo_id"),
            pl.col("opponent_team_id").cast(pl.Int32).alias("rival_id"),
            (pl.col("home_away") == "home").alias("es_local"),
            pl.col("starter").fill_null(False).alias("titular"),
            (pl.col("minutes").fill_null(0) > 0).alias("jugo"),
            pl.col("minutes").fill_null(0).cast(pl.Float64).alias("min"),
            *(
                pl.col(origen).fill_null(0).cast(pl.Float64).alias(destino)
                for origen, destino in (
                    ("points", "pts"),
                    ("rebounds", "reb"),
                    ("assists", "ast"),
                    ("three_point_field_goals_made", "fg3"),
                    ("steals", "stl"),
                    ("blocks", "blk"),
                    ("turnovers", "tov"),
                    ("field_goals_attempted", "fga"),
                    ("free_throws_attempted", "fta"),
                    ("three_point_field_goals_attempted", "fg3a"),
                    ("offensive_rebounds", "oreb"),
                    ("fouls", "pf"),
                )
            ),
        )
        .unique(["partido_id", "jugador_id"], keep="first", maintain_order=True)
        .sort("fecha", "partido_id", "equipo_id", "jugador_id")
    )


def equipos_partido(jugadores: pl.DataFrame) -> pl.DataFrame:
    """Totales por equipo sumados de los jugadores, con posesiones estimadas y los del rival."""
    suma = (
        jugadores.group_by("partido_id", "equipo_id")
        .agg(
            pl.first("temporada", "playoffs", "fecha", "inicio", "rival_id", "es_local"),
            pl.sum("min", "pts", "reb", "ast", "fg3", "fga", "fta", "oreb", "tov"),
        )
        .filter(pl.col("min") >= 200)
    )
    propio = suma.with_columns((pl.col("fga") + 0.44 * pl.col("fta") - pl.col("oreb") + pl.col("tov")).alias("pos_propias"))
    rival = propio.select(
        "partido_id",
        pl.col("equipo_id").alias("rival_id"),
        pl.col("pts").alias("pts_rival"),
        pl.col("pos_propias").alias("pos_rival"),
    )
    return (
        propio.join(rival, on=["partido_id", "rival_id"])
        .with_columns(((pl.col("pos_propias") + pl.col("pos_rival")) / 2).alias("posesiones"))
        .with_columns(
            (100 * pl.col("pts") / pl.col("posesiones")).alias("ofensiva"),
            (100 * pl.col("pts_rival") / pl.col("posesiones")).alias("defensiva"),
            (pl.col("posesiones") * 240 / pl.col("min")).alias("ritmo"),
        )
        .drop("pos_propias", "pos_rival")
        .sort("fecha", "partido_id", "equipo_id")
    )


def calendario(crudo: pl.DataFrame) -> pl.DataFrame:
    return (
        crudo.filter(pl.col("home_id").is_in(EQUIPOS_NBA) & pl.col("away_id").is_in(EQUIPOS_NBA))
        .filter(pl.col("time_valid").fill_null(True))
        .filter(~pl.col("status_type_name").is_in(["STATUS_POSTPONED", "STATUS_CANCELED"]))
        .select(
            pl.col("game_id").cast(pl.Int64).alias("partido_id"),
            pl.col("season").cast(pl.Int32).alias("temporada"),
            (pl.col("season_type") != 2).alias("playoffs"),
            pl.col("game_date").alias("fecha"),
            pl.col("date").str.to_datetime("%Y-%m-%dT%H:%MZ", time_zone="UTC").alias("inicio"),
            pl.col("home_id").cast(pl.Int32).alias("local_id"),
            pl.col("away_id").cast(pl.Int32).alias("visita_id"),
            pl.when(pl.col("status_type_completed")).then(pl.lit("final")).otherwise(pl.lit("programado")).alias("estado"),
            pl.col("home_score").cast(pl.Int32, strict=False).alias("marcador_local"),
            pl.col("away_score").cast(pl.Int32, strict=False).alias("marcador_visita"),
        )
        .unique("partido_id", keep="last")
        .sort("inicio", "partido_id")
    )


def reporte_oficial(crudo: pl.DataFrame, jugadores: pl.DataFrame, con_corte: bool = True) -> pl.DataFrame:
    """Estado de cada jugador según el último reporte.

    Para entrenar se corta a la hora en que el sistema lo tendría; para proyectar se usa lo más reciente.
    """
    corte = pl.col("game_date").dt.combine(HORA_CORTE)
    ultimo = (
        crudo.filter(pl.col("report_player_name").is_not_null() & pl.col("current_status").is_in(list(ESTADOS)))
        .filter((pl.col("report_datetime").dt.replace_time_zone(None) <= corte) if con_corte else pl.lit(True))
        .sort("report_datetime")
        .group_by("game_date", "report_player_name", maintain_order=True)
        .agg(pl.last("current_status", "reason", "report_datetime"))
    )
    claves = pl.DataFrame({"report_player_name": ultimo["report_player_name"].unique()}).with_columns(
        pl.col("report_player_name").map_elements(clave_nombre, return_dtype=pl.String).alias("clave")
    )
    return (
        ultimo.join(claves, on="report_player_name")
        .join(_ids_por_nombre(jugadores), on="clave")
        .select(
            pl.col("game_date").alias("fecha"),
            "jugador_id",
            pl.col("current_status").replace_strict(ESTADOS).alias("estado"),
            pl.col("reason").alias("motivo"),
            pl.col("report_datetime").alias("momento"),
        )
        .unique(["fecha", "jugador_id"], keep="last")
    )


def _ids_por_nombre(jugadores: pl.DataFrame) -> pl.DataFrame:
    """Solo nombres que apuntan a un único jugador: un homónimo no debe recibir la lesión de otro."""
    return (
        jugadores.select("jugador_id", "nombre")
        .unique()
        .with_columns(pl.col("nombre").map_elements(clave_nombre, return_dtype=pl.String).alias("clave"))
        .group_by("clave")
        .agg(pl.col("jugador_id").unique())
        .filter(pl.col("jugador_id").list.len() == 1)
        .select("clave", pl.col("jugador_id").list.first())
    )


def lesiones_actuales(crudo: pl.DataFrame) -> pl.DataFrame:
    return (
        crudo.filter(pl.col("as_of_date") == pl.col("as_of_date").max())
        .filter(pl.col("status").is_in(list(ESTADOS)))
        .select(
            pl.col("athlete_id").cast(pl.Int32).alias("jugador_id"),
            pl.col("status").replace_strict(ESTADOS).alias("estado"),
            pl.col("detail_type").alias("motivo"),
            pl.col("detail_return_date").alias("regreso"),
            pl.col("as_of_date").alias("momento"),
        )
        .unique("jugador_id", keep="last")
    )
