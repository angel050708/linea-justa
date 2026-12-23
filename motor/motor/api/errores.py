"""Cuerpo de error uniforme. Nunca salen trazas ni SQL."""

import logging

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg_pool import PoolTimeout
from starlette.exceptions import HTTPException

from motor.cuentas.errores import Rechazado

log = logging.getLogger(__name__)

_GENERICOS = {
    400: ("peticion_invalida", "Petición mal formada."),
    401: ("sin_autorizacion", "Falta la clave o no es válida."),
    404: ("no_encontrado", "No existe."),
    405: ("metodo_no_permitido", "Método no permitido."),
    422: ("datos_invalidos", "Los datos enviados no son válidos."),
    503: ("no_disponible", "Servicio ocupado o no disponible. Intenta en un momento."),
    500: ("interno", "Error interno."),
}


def respuesta_error(estado: int, mensaje: str | None = None) -> JSONResponse:
    codigo, generico = _GENERICOS.get(estado, _GENERICOS[500])
    return JSONResponse({"error": {"codigo": codigo, "mensaje": mensaje or generico}}, status_code=estado)


class NoEncontrado(HTTPException):
    def __init__(self) -> None:
        super().__init__(404)


def registrar(app: FastAPI) -> None:
    @app.exception_handler(Rechazado)
    def rechazado(_: Request, error: Rechazado) -> JSONResponse:
        cuerpo = {"error": {"codigo": error.codigo, "mensaje": error.mensaje}}
        return JSONResponse(cuerpo, status_code=error.estado)

    @app.exception_handler(HTTPException)
    def http(_: Request, error: HTTPException) -> JSONResponse:
        return respuesta_error(error.status_code)

    @app.exception_handler(RequestValidationError)
    def validacion(_: Request, error: RequestValidationError) -> JSONResponse:
        return respuesta_error(400 if any(e["type"] == "json_invalid" for e in error.errors()) else 422)

    @app.exception_handler(psycopg.OperationalError)
    @app.exception_handler(PoolTimeout)
    def base_caida(_: Request, error: Exception) -> JSONResponse:
        log.warning("base de datos no disponible: %s", type(error).__name__)
        return respuesta_error(503)

    @app.exception_handler(Exception)
    def inesperado(_: Request, error: Exception) -> JSONResponse:
        return respuesta_error(500)
