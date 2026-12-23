"""Rutas de /v1. La lógica está en los módulos de al lado."""

from datetime import date
from threading import BoundedSemaphore
from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, Path, Query, Request

from motor.api import calculos, comun, cuotas, estado, jugadores, liga, lineas, partidos, picks, rendimiento, vivo
from motor.api import esquemas as e
from motor.api.identidad import Quien, persona_actual
from motor.cuentas import errores, usos

Con = Annotated[psycopg.Connection, Depends(comun.conexion)]
_EVALUANDO = BoundedSemaphore(3)
IdRuta = Annotated[int, Path(ge=1, le=2**53)]

# Todo lo de aquí exige una sesión de persona.
v1 = APIRouter(prefix="/v1", dependencies=[Depends(persona_actual)])


@v1.get("/estado")
def ver_estado(con: Con) -> e.Estado:
    return estado.estado(con)


@v1.get("/jornada")
def ver_jornada(con: Con, fecha: date | None = None) -> e.Jornada:
    return partidos.jornada(con, fecha)


@v1.get("/partidos/{partido_id}")
def ver_partido(con: Con, quien: Quien, partido_id: IdRuta) -> e.PartidoDetalle:
    return partidos.detalle(con, partido_id, quien)


@v1.get("/vivo")
def ver_vivo(con: Con, fecha: date | None = None) -> e.Vivo:
    return vivo.jornada(con, fecha)


@v1.get("/vivo/{partido_id}")
def ver_partido_en_vivo(con: Con, partido_id: IdRuta) -> e.PartidoVivoDetalle:
    return vivo.partido(con, partido_id)


@v1.get("/picks")
def ver_picks(con: Con, quien: Quien, fecha: date | None = None) -> e.PicksDia:
    return picks.del_dia(con, fecha, quien)


@v1.get("/parlays")
def ver_parlays(con: Con, quien: Quien, fecha: date | None = None) -> e.ParlaysDia:
    return picks.parlays_del_dia(con, fecha, quien)


@v1.get("/jugadores")
def buscar_jugadores(con: Con, buscar: Annotated[str, Query(min_length=2, max_length=40)]) -> list[e.JugadorBreve]:
    return jugadores.buscar(con, buscar)


@v1.get("/jugadores/{jugador_id}")
def ver_jugador(con: Con, jugador_id: IdRuta) -> e.JugadorDetalle:
    return jugadores.detalle(con, jugador_id)


@v1.get("/defensa")
def ver_defensa(con: Con, ventana: e.Ventana = "temporada") -> e.TablaDefensa:
    return liga.defensa(con, ventana)


@v1.get("/lideres")
def ver_lideres(con: Con, estadistica: e.Estadistica = "pts") -> e.Lideres:
    return liga.lideres(con, estadistica)


@v1.get("/rendimiento")
def ver_rendimiento(con: Con) -> e.Rendimiento:
    return rendimiento.rendimiento(con)


@v1.post("/parlay/evaluar")
def evaluar_parlay(con: Con, peticion: e.PeticionParlay) -> e.EvaluacionParlay:
    # Cada cálculo ocupa una conexión: con tope, muchos a la vez no dejan sin servicio al resto.
    if not _EVALUANDO.acquire(timeout=3):
        raise errores.ocupado()
    try:
        return calculos.evaluar_parlay(con, peticion)
    finally:
        _EVALUANDO.release()


@v1.post("/escenario")
def escenario(request: Request, con: Con, quien: Quien, peticion: e.PeticionEscenario) -> e.RespuestaEscenario:
    with usos.cupo(request.app.state.cuentas, quien, "escenario"):
        return calculos.recalcular_escenario(con, peticion)


@v1.get("/cuotas")
def ver_cuotas(con: Con, quien: Quien, filtro: Annotated[cuotas.Filtro, Query()]) -> e.Cuotas:
    return cuotas.cuotas(con, filtro, quien)


@v1.post("/lineas/evaluar")
def evaluar_lineas(request: Request, con: Con, quien: Quien, peticion: e.PeticionLineas) -> e.LineasEvaluadas:
    with usos.cupo(request.app.state.cuentas, quien, "tu_casa"):
        return lineas.evaluar(con, peticion)


@v1.post("/parlay/sugerir")
def sugerir_parlay(request: Request, con: Con, quien: Quien, peticion: e.PeticionSugerencia) -> e.Sugerencias:
    with usos.cupo(request.app.state.cuentas, quien, "sugerir"):
        return calculos.sugerir_parlay(con, peticion)
