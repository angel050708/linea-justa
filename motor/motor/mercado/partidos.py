"""Cuotas de ganador, hándicap y total que publica sportsdataverse."""

import logging
from datetime import date, time, timedelta

import polars as pl
import psycopg

from motor.datos import catalogo
from motor.mercado.margen import americana_a_decimal

HORA_CAPTURA = time(7, 5)  # UTC; la fuente solo da el día y corre a esa hora
log = logging.getLogger(__name__)


def _decimal(americana) -> float | None:
    try:
        return round(americana_a_decimal(float(americana)), 4)
    except (TypeError, ValueError):
        return None


def _momento(columna: str = "as_of_date") -> pl.Expr:
    return pl.col(columna).dt.combine(HORA_CAPTURA).dt.replace_time_zone("UTC")


def de_yahoo(crudo: pl.DataFrame, partidos: pl.DataFrame) -> list[tuple]:
    filas = (
        crudo.filter((pl.col("game_status") == "PREGAME") & (pl.col("bet_status") == "AVAILABLE"))
        .with_columns(_momento().alias("capturada"))
        .join(
            partidos.select("partido_id", "local_id", "visita_id", "inicio"),
            left_on=["espn_home_team_id", "espn_away_team_id"],
            right_on=["local_id", "visita_id"],
        )
        .filter((pl.col("inicio") - pl.col("start_time")).abs() < timedelta(hours=12))
    )
    salida = []
    for f in filas.iter_rows(named=True):
        cuota = _decimal(f["odds_american"])
        de_local = f["espn_option_team_id"] == f["espn_home_team_id"]
        if f["bet_type"] == "OVER_UNDER":
            mercado, lado, linea = "total", {"over": "mas", "under": "menos"}.get(f["option_key"]), f["option_value"]
        elif f["bet_type"] == "SPREAD":
            mercado, lado, linea = "handicap", "local" if de_local else "visita", f["option_value"]
        elif f["bet_type"] == "MONEY_LINE":
            mercado, lado, linea = "ganador", "local" if de_local else "visita", None
        else:
            continue
        if cuota and lado and (linea is not None or mercado == "ganador"):
            salida.append((f["partido_id"], mercado, linea, lado, "yahoo", cuota, f["capturada"]))
    return salida


def de_espn(crudo: pl.DataFrame, partidos: pl.DataFrame) -> list[tuple]:
    conocidos = set(partidos["partido_id"])
    filas = crudo.filter(pl.col("status_state") == "pre").with_columns(_momento().alias("capturada"))
    salida = []
    for f in filas.iter_rows(named=True):
        if f["event_id"] not in conocidos:
            continue

        def vigente(campo: str, fila=f):
            cierre = fila[f"{campo}_close"]
            return fila[f"{campo}_open"] if cierre is None else cierre

        handicap, total = vigente("home_spread"), vigente("total")
        for mercado, lado, linea, precio in (
            ("ganador", "local", None, vigente("home_moneyline")),
            ("ganador", "visita", None, vigente("away_moneyline")),
            ("handicap", "local", handicap, vigente("home_spread_odds")),
            ("handicap", "visita", None if handicap is None else -handicap, vigente("away_spread_odds")),
            ("total", "mas", total, vigente("over_odds")),
            ("total", "menos", total, vigente("under_odds")),
        ):
            cuota = _decimal(precio)
            if cuota and (linea is not None or mercado == "ganador"):
                salida.append((f["event_id"], mercado, linea, lado, "draftkings", cuota, f["capturada"]))
    return salida


def importar(con: psycopg.Connection, partidos: pl.DataFrame, hoy: date) -> int:
    temporada = [catalogo.temporada_actual(hoy)]
    filas = de_yahoo(catalogo.leer("cuotas_yahoo", temporada), partidos)
    filas += de_espn(catalogo.leer("cuotas_espn", temporada), partidos)
    with con.cursor() as cursor:
        cursor.executemany(
            "insert into cuotas (partido_id, mercado, linea, lado, casa, cuota, capturada)"
            " values (%s,%s,%s,%s,%s,%s,%s) on conflict do nothing",
            filas,
        )
    log.info("cuotas de partido: %d", len(filas))
    return len(filas)
