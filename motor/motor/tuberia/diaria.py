"""Corrida diaria: actualizar datos, proyectar lo que viene, elegir picks y liquidar lo jugado."""

import logging
from datetime import UTC, datetime, time, timedelta

import polars as pl
from psycopg.types.json import Jsonb

from motor.bd.conexion import conectar
from motor.config import ESTE
from motor.datos import catalogo, motivos, normalizar
from motor.mercado import partidos as cuotas_partido
from motor.mercado import the_odds_api
from motor.modelos import almacen, escenario, servir
from motor.modelos.parlay import version_activa
from motor.modelos.partido import variables
from motor.picks.boletas import anular_abandonadas, liquidar_boletas
from motor.picks.liquidar import liquidar
from motor.tuberia import precios, tablas
from motor.tuberia.entrenar import entrenar
from motor.tuberia.historico import Historico
from motor.variables import construir

log = logging.getLogger(__name__)
DIAS_ADELANTE = 1
HORA_ESPN = time(2, 0)  # La lista de ESPN se captura a las 7:00 UTC.


def _estados_hoy(h: Historico, futuros: pl.DataFrame, temporada: int) -> pl.DataFrame:
    """Lo último que se sabe de cada jugador: reporte oficial o lista de ESPN, el más reciente."""
    columnas = ["fecha", "jugador_id", "estado", "motivo", "momento", "fuente"]
    fechas = futuros.select("fecha").unique()
    # Un "fuera" con regreso previsto antes del partido queda como duda, no como baja segura.
    vuelve = pl.col("regreso").str.to_date(strict=False) <= pl.col("fecha")
    espn = (
        normalizar.lesiones_actuales(catalogo.leer("lesiones", [temporada]))
        .join(fechas, how="cross")
        .with_columns(
            pl.col("momento").dt.combine(HORA_ESPN).cast(pl.Datetime("us")),
            pl.lit("espn").alias("fuente"),
            pl.when((pl.col("estado") == "fuera") & vuelve).then(pl.lit("dudoso")).otherwise(pl.col("estado")).alias("estado"),
        )
    )
    oficial = (
        normalizar.reporte_oficial(catalogo.leer("reporte", [temporada]), h.jugadores, con_corte=False)
        .join(fechas, on="fecha")
        .with_columns(pl.lit("reporte NBA").alias("fuente"), pl.col("momento").cast(pl.Datetime("us")))
    )
    # La lista de ESPN no distingue "probable" de "dudoso": solo manda si confirma una baja más reciente.
    baja_nueva = (
        espn.filter(pl.col("estado") == "fuera")
        .join(oficial.select("fecha", "jugador_id", pl.col("momento").alias("m")), on=["fecha", "jugador_id"])
        .filter(pl.col("momento") > pl.col("m"))
    )
    juntos = pl.concat([baja_nueva.select(columnas), oficial.select(columnas), espn.select(columnas)])
    return juntos.unique(["fecha", "jugador_id"], keep="first", maintain_order=True).with_columns(
        pl.col("momento").dt.replace_time_zone(str(ESTE)),
        pl.col("motivo").map_elements(motivos.traducir, return_dtype=pl.String),
    )


def activar(con, paquete: almacen.Paquete, metricas: dict, hasta, contra: dict | None) -> None:
    if contra:
        con.execute(
            "insert into contra_mercado (datos) values (%s) on conflict (id) do update set datos = excluded.datos, medido = now()",
            (Jsonb(contra),),
        )
    con.execute("update modelos set activo = false where activo")
    con.execute(
        "insert into modelos (version, entrenado_en, datos_hasta, metricas, activo) values (%s, now(), %s, %s, true)",
        (paquete.version, hasta, Jsonb(metricas)),
    )


def _abrir(con, tipo: str) -> int:
    con.execute("update corridas set estado = 'error', fin = now(), error = 'interrumpida' where estado = 'en_curso'")
    return con.execute("insert into corridas (tipo) values (%s) returning id", (tipo,)).fetchone()["id"]


def correr(ahora: datetime | None = None, reentrenar: bool = False) -> None:
    ahora = ahora or datetime.now(UTC)
    hoy = ahora.astimezone(ESTE).date()
    temporada = catalogo.temporada_actual(hoy)
    with conectar() as con:
        corrida = _abrir(con, "entrenamiento" if reentrenar else "diaria")
        con.commit()
        try:
            fuentes = catalogo.actualizar(hoy, todo=reentrenar)
            falta_modelo = not con.execute("select 1 from modelos where activo").fetchone()
            con.commit()
            if reentrenar or falta_modelo:
                activar(con, *entrenar(hoy))
                con.commit()
                almacen.limpiar()
            _corrida(con, corrida, ahora, hoy, temporada)
            con.execute(
                "update corridas set fin = now(), estado = 'ok', fuentes = %s, version_modelo ="
                " (select version from modelos where activo) where id = %s",
                (Jsonb(fuentes), corrida),
            )
            con.commit()
        except Exception as error:
            con.rollback()
            con.execute(
                "update corridas set fin = now(), estado = 'error', error = %s where id = %s",
                (type(error).__name__, corrida),
            )
            con.commit()
            raise


def _plantel(temporada: int) -> pl.DataFrame:
    return catalogo.leer("plantillas", [temporada]).select(
        pl.col("athlete_id").cast(pl.Int32).alias("jugador_id"), pl.col("team_id").cast(pl.Int32).alias("equipo_id")
    )


def _corrida(con, corrida: int, ahora: datetime, hoy, temporada: int) -> None:
    h = Historico.cargar(hoy)
    crudo = catalogo.leer("jugadores", [temporada])
    recientes = h.jugadores.filter(pl.col("temporada") >= temporada - 1)
    calendario = h.calendario.filter(pl.col("temporada") >= temporada - 1)
    tablas.equipos(con, crudo)
    tablas.jugadores(con, catalogo.leer("plantillas", [temporada]), recientes)
    tablas.partidos(con, calendario)
    tablas.bitacora(con, h.jugadores, h.equipos)
    tablas.perfiles(con, h.equipos)
    tablas.defensas(con, h.jugadores)
    cuotas_partido.importar(con, calendario.filter(pl.col("temporada") == temporada), hoy)
    liquidar(con)
    liquidar_boletas(con, [f["id"] for f in con.execute("select id from partidos where fecha >= current_date - 4")])
    anular_abandonadas(con)
    con.commit()

    futuros = calendario.filter(
        (pl.col("estado") == "programado") & (pl.col("inicio") > ahora) & (pl.col("fecha") <= hoy + timedelta(days=DIAS_ADELANTE))
    )
    if futuros.is_empty():
        log.info("sin partidos por proyectar")
        return
    the_odds_api.capturar(con, futuros["partido_id"].to_list())
    paquete = almacen.cargar(version_activa(con))
    hoy_estados = _estados_hoy(h, futuros, temporada)
    tablas.lesiones(con, hoy_estados.sort("fecha").unique("jugador_id", keep="first"))
    estados = pl.concat(
        [
            h.estados.filter(~pl.col("fecha").is_in(futuros["fecha"].implode())).select("fecha", "jugador_id", "estado"),
            hoy_estados.select("fecha", "jugador_id", "estado"),
        ]
    )
    filas, fuerza, panel = construir.construir(h.jugadores, h.equipos, estados, futuros, paquete.prob_jugar, _plantel(temporada))
    ids = futuros["partido_id"].to_list()
    filas, panel = (t.filter(pl.col("partido_id").is_in(ids)) for t in (filas, panel))
    todos = pl.concat(
        [
            h.partidos().select(c := ["partido_id", "temporada", "playoffs", "fecha", "local_id", "visita_id"]),
            futuros.select(c),
        ]
    )
    tabla = variables(fuerza, panel, todos).filter(pl.col("partido_id").is_in(ids))
    props = servir.proyecciones(paquete, filas)
    por_partido = servir.proyeccion_partido(paquete, tabla)

    tablas.proyecciones(con, corrida, ids, por_partido, props)
    escenario.guardar(
        corrida,
        filas=filas,
        panel=panel,
        fuerza=fuerza.filter(pl.col("partido_id").is_in(ids)),
        partidos=tabla.select(
            "partido_id",
            "temporada",
            "fecha",
            "playoffs",
            "local_id",
            "visita_id",
            "descanso_l",
            "descanso_v",
            "d_descanso",
            "atras_l",
            "atras_v",
        ),
    )
    log.info("partidos %d, proyecciones %d", len(ids), len(props))
    precios.aplicar(con, corrida, ahora)
