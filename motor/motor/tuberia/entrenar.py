"""Valida, entrena con todo el histórico y guarda una versión nueva del modelo."""

import logging
from datetime import UTC, date, datetime

import httpx
import polars as pl

from motor.config import PRIMERA_TEMPORADA
from motor.datos import catalogo
from motor.mercado import historico
from motor.modelos import almacen, correlacion, validacion
from motor.modelos.jugador import ModeloJugador
from motor.modelos.partido import ModeloPartido, variables
from motor.tuberia import medir
from motor.tuberia.historico import Historico
from motor.variables import construir, plantilla

log = logging.getLogger(__name__)
TEMPORADAS_VALIDADAS = 4  # la primera solo calibra


def _contra_mercado(h: Historico, modelo: ModeloJugador, filas: pl.DataFrame, tabla: pl.DataFrame, temporada: int):
    """Si Kalshi falla, el entrenamiento sigue: solo se conserva la medición anterior."""
    siglas = dict(catalogo.leer("jugadores", [temporada]).filter(pl.col("team_id") <= 30)
                  .select("team_id", "team_abbreviation").unique().iter_rows())  # fmt: skip
    actuales = h.partidos().filter(pl.col("temporada") == temporada)
    partidos = {
        (f["fecha"], siglas[f["visita_id"]], siglas[f["local_id"]]): (f["partido_id"], f["inicio"])
        for f in actuales.iter_rows(named=True)
    }
    try:
        historico.actualizar(partidos, (*medir.PROPS, *medir.PARTIDO))
        partido = ModeloPartido.entrenar(tabla.filter(pl.col("temporada") < temporada))
        # Con las proyecciones ya calibradas de la temporada, que el modelo no vio.
        proyectadas = partido.proyectar(tabla.filter(pl.col("temporada") == temporada))
        return medir.medir(modelo, modelo.proyectar(filas), partido, proyectadas, siglas)
    except (httpx.HTTPError, KeyError, ValueError) as error:
        log.warning("no se pudo medir contra el mercado: %s", type(error).__name__)
        return None


def entrenar(hoy: date) -> tuple[almacen.Paquete, dict, date, dict | None]:
    h = Historico.cargar(hoy)
    _, _, panel = construir.construir(h.jugadores, h.equipos, h.estados)
    prob = plantilla.medir_probabilidades(panel, h.jugadores)
    filas, fuerza, panel = construir.construir(h.jugadores, h.equipos, h.estados, prob_jugar=prob)
    # La primera temporada solo da contexto: sus medias de liga saldrían de sí misma.
    filas = filas.filter(pl.col("temporada") > PRIMERA_TEMPORADA)
    ultima = filas["temporada"].max()
    temporadas = list(range(ultima - TEMPORADAS_VALIDADAS + 1, ultima + 1))

    metricas, fuera_de_muestra, normales, a_ciegas = validacion.jugadores(filas, temporadas)
    log.info("validación de jugadores lista")
    partidos = h.partidos()
    tabla = variables(fuerza, panel, partidos).join(partidos.select("partido_id", "margen", "total"), on="partido_id")
    tabla = tabla.filter(pl.col("temporada") > PRIMERA_TEMPORADA)
    metricas["partido"], z_partido = validacion.partidos(tabla, temporadas[1:])

    jugador = ModeloJugador.entrenar(filas)
    jugador.calibrar(fuera_de_muestra)
    con_juego = normales.join(z_partido, on="partido_id").with_columns(
        pl.when(pl.col("es_local") == 1).then(pl.col("z_margen")).otherwise(-pl.col("z_margen")).alias("z_margen")
    )
    paquete = almacen.Paquete(
        datetime.now(UTC).strftime("%Y%m%d-%H%M%S"),
        jugador,
        ModeloPartido.entrenar(tabla),
        correlacion.medir(con_juego),
        prob,
    )
    almacen.guardar(paquete)
    contra = _contra_mercado(h, a_ciegas, fuera_de_muestra.filter(pl.col("temporada") == ultima), tabla, ultima)
    return paquete, metricas, filas["fecha"].max(), contra
