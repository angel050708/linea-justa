"""Lo que pide cálculo al motor: evaluar un parlay y recalcular un partido."""

import logging
import threading
from contextlib import contextmanager
from importlib import import_module

from starlette.exceptions import HTTPException

from motor.api import comun
from motor.api import esquemas as e
from motor.api.errores import NoEncontrado
from motor.mercado import margen
from motor.picks.sugerir import MARGEN_EV

log = logging.getLogger(__name__)

# El escenario usa mucha CPU: uno a la vez.
_turno_escenario = threading.BoundedSemaphore(1)
_turno_sugerencia = threading.BoundedSemaphore(1)


def _del_motor(funcion, *argumentos):
    """Se importa al usarse: los modelos cargan librerías pesadas."""
    modulo, nombre = funcion.rsplit(".", 1)
    try:
        return getattr(import_module(modulo), nombre)(*argumentos)
    except LookupError as error:
        log.warning("%s: no encontrado (%s)", nombre, error)
        raise NoEncontrado() from error
    except ValueError as error:
        log.warning("%s: datos inválidos (%s)", nombre, error)
        raise HTTPException(422) from error


@contextmanager
def _turno(semaforo: threading.BoundedSemaphore):
    if not semaforo.acquire(blocking=False):
        raise HTTPException(503)
    try:
        yield
    finally:
        semaforo.release()


def evaluar_parlay(con, peticion: e.PeticionParlay) -> e.EvaluacionParlay:
    patas = [pata.model_dump() for pata in peticion.patas]
    resultado = _del_motor("motor.modelos.parlay.evaluar", con, patas)
    prob, cuota = resultado["probConjunta"], peticion.cuota
    if not prob > 0:
        raise HTTPException(422)
    return e.EvaluacionParlay.model_validate(
        {
            **resultado,
            "cuotaJusta": 1 / prob,
            "cuotaMinima": margen.cuota_minima(prob, MARGEN_EV),
            "ev": None if cuota is None else margen.ev(prob, cuota),
            "fraccionBanca": None if cuota is None else margen.kelly(prob, cuota),
        }
    )


def recalcular_escenario(con, peticion: e.PeticionEscenario) -> e.RespuestaEscenario:
    if not con.execute("select 1 from partidos where id = %s", (peticion.partido_id,)).fetchone():
        raise NoEncontrado()
    with _turno(_turno_escenario):
        resultado = _del_motor(
            "motor.modelos.escenario.recalcular",
            con,
            peticion.partido_id,
            peticion.fuera,
            peticion.juegan,
        )
    respuesta = e.RespuestaEscenario.model_validate(resultado)
    ids = [p.jugador.id for p in respuesta.proyecciones]
    dorsales = {f["id"]: f["dorsal"] for f in con.execute("select id, dorsal from jugadores where id = any(%s)", (ids,))}
    # Un escenario es solo el modelo: los precios corresponden a las bajas anunciadas.
    for proyeccion in respuesta.proyecciones:
        proyeccion.con_mercado, proyeccion.media_modelo = False, proyeccion.media
        proyeccion.jugador.dorsal = dorsales.get(proyeccion.jugador.id)
    respuesta.proyeccion.final = None
    return respuesta


def sugerir_parlay(con, peticion: e.PeticionSugerencia) -> e.Sugerencias:
    candidatas = None if peticion.candidatas is None else [c.model_dump() for c in peticion.candidatas]
    with _turno(_turno_sugerencia):
        resultado = _del_motor(
            "motor.picks.sugerir.sugerir",
            con,
            peticion.fecha or comun.fecha_con_partidos_por_jugar(con),
            peticion.cuota_objetivo,
            peticion.patas_max,
            peticion.casa,
            candidatas,
        )
    return e.Sugerencias.model_validate(resultado)
