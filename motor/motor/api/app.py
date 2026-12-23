"""Aplicación FastAPI. Solo la llama la web, por la red interna y con la clave compartida."""

import hmac
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from motor.api import errores
from motor.api.rutas import v1
from motor.api.rutas_cuentas import privadas, publicas
from motor.bd.conexion import crear_pool
from motor.cuentas.personas import MODOS


@asynccontextmanager
async def _vida(app: FastAPI):
    app.state.pool.open()
    app.state.cuentas.open()
    try:
        yield
    finally:
        app.state.pool.close()
        app.state.cuentas.close()


def _auditoria() -> None:
    registro = logging.getLogger("motor.auditoria")
    if not registro.handlers:
        salida = logging.StreamHandler()
        salida.setFormatter(logging.Formatter("%(asctime)s auditoria %(message)s"))
        registro.addHandler(salida)
        registro.setLevel(logging.INFO)


def crear_app() -> FastAPI:
    clave = os.environ.get("CLAVE_INTERNA", "").encode()
    if not clave:
        raise RuntimeError("Falta CLAVE_INTERNA")
    url_cuentas = os.environ.get("DATABASE_CUENTAS_URL")
    if not url_cuentas:
        raise RuntimeError("Falta DATABASE_CUENTAS_URL")
    modo = os.environ.get("REGISTRO") or "invitacion"
    if modo not in MODOS:
        raise RuntimeError("REGISTRO debe ser cerrado, invitacion o abierto")
    _auditoria()
    app = FastAPI(lifespan=_vida, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.pool = crear_pool()
    app.state.cuentas = crear_pool(url_cuentas, solo_lectura=False)
    app.state.registro = modo
    errores.registrar(app)

    @app.middleware("http")
    async def exigir_clave(request: Request, siguiente):
        recibida = request.headers.get("x-clave-interna", "").encode("latin-1")
        if request.url.path != "/salud" and not hmac.compare_digest(recibida, clave):
            return errores.respuesta_error(401)
        return await siguiente(request)

    @app.get("/salud")
    def salud() -> dict[str, bool]:
        with app.state.pool.connection() as con:
            con.execute("select 1")
        return {"ok": True}

    for rutas in (publicas, privadas, v1):
        app.include_router(rutas)
    return app
