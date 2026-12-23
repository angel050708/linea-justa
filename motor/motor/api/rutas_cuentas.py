"""Rutas de cuentas, boletas y administración."""

from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Request

from motor.api import esquemas as e
from motor.api import seguidas
from motor.api.identidad import Dueno, Quien, ip_de, persona_actual, solo_dueno, token_de
from motor.cuentas import admin, personas, sesiones, usos
from motor.cuentas.sesiones import Persona

publicas = APIRouter(prefix="/v1/cuentas")
privadas = APIRouter(prefix="/v1", dependencies=[Depends(persona_actual)])
_duena = APIRouter(prefix="/admin", dependencies=[Depends(solo_dueno)])
IdRuta = Annotated[int, Path(ge=1, le=2**53)]


def _usuario(persona: Persona) -> dict:
    return {**asdict(persona), "plan": persona.plan}


def _sesion(token: str, vence, persona: Persona) -> e.Sesion:
    return e.Sesion(token=token, vence=vence, usuario=e.Usuario(**_usuario(persona)))


@publicas.get("/registro")
def ver_registro(request: Request) -> e.ModoRegistro:
    return e.ModoRegistro(modo=request.app.state.registro)


@publicas.post("/entrar")
def entrar(request: Request, peticion: e.Entrar) -> e.Sesion:
    return _sesion(*personas.entrar(request.app.state.cuentas, peticion.usuario, peticion.clave, ip_de(request)))


@publicas.post("/registrar")
def registrar(request: Request, peticion: e.Registrar) -> e.Sesion:
    estado = request.app.state
    return _sesion(*personas.registrar(estado.cuentas, estado.registro, peticion.model_dump(), ip_de(request)))


@privadas.get("/cuentas/yo")
def ver_cuenta(request: Request, quien: Quien) -> e.Cuenta:
    with request.app.state.cuentas.connection() as con:
        return e.Cuenta(usuario=e.Usuario(**_usuario(quien)), uso_hoy=usos.de_hoy(con, quien))


@privadas.post("/cuentas/salir")
def salir(request: Request) -> e.Hecho:
    with request.app.state.cuentas.connection() as con:
        sesiones.revocar(con, token_de(request))
    return e.Hecho()


@privadas.post("/cuentas/clave")
def cambiar_clave(request: Request, quien: Quien, peticion: e.CambiarClave) -> e.Sesion:
    return _sesion(*personas.cambiar_clave(request.app.state.cuentas, quien, peticion.actual, peticion.nueva))


@privadas.post("/cuentas/borrar")
def borrar(request: Request, quien: Quien, peticion: e.Borrar) -> e.Hecho:
    personas.borrar(request.app.state.cuentas, quien, peticion.clave)
    return e.Hecho()


@privadas.get("/seguidas")
def ver_seguidas(request: Request, quien: Quien) -> e.Seguidas:
    return seguidas.listar(request.app.state, quien)


@privadas.post("/seguidas")
def seguir(request: Request, quien: Quien, peticion: e.PeticionBoleta) -> e.Boleta:
    # Crear una boleta revela su probabilidad: sin tope diario, borrar y volver a crear sacaría las de todas las líneas.
    with usos.cupo(request.app.state.cuentas, quien, "seguir"):
        return seguidas.crear(request.app.state, quien, peticion)


@privadas.delete("/seguidas/{boleta_id}")
def dejar(request: Request, quien: Quien, boleta_id: IdRuta) -> e.Hecho:
    seguidas.borrar(request.app.state, quien, boleta_id)
    return e.Hecho()


@_duena.get("/personas")
def ver_personas(
    request: Request,
    buscar: Annotated[str, Query(max_length=60)] = "",
    desde: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> e.Personas:
    with request.app.state.cuentas.connection() as con:
        datos = admin.listar(con, buscar.strip(), desde)
    return e.Personas(**{**datos, "personas": [e.PersonaAdmin(**_usuario(p)) for p in datos["personas"]]})


@_duena.post("/pro")
def dar_pro(request: Request, dueno: Dueno, peticion: e.DarPro) -> e.PersonaAdmin:
    with request.app.state.cuentas.connection() as con, con.transaction():
        persona = admin.dar_pro(con, dueno.id, peticion.usuario_id, peticion.dias, peticion.referencia)
    return e.PersonaAdmin(**_usuario(persona))


@_duena.post("/suspender")
def suspender(request: Request, dueno: Dueno, peticion: e.Suspender) -> e.PersonaAdmin:
    with request.app.state.cuentas.connection() as con, con.transaction():
        persona = admin.suspender(con, dueno.id, peticion.usuario_id, peticion.suspendida)
    return e.PersonaAdmin(**_usuario(persona))


@_duena.post("/invitaciones")
def crear_invitacion(request: Request, dueno: Dueno, peticion: e.NuevaInvitacion) -> e.Invitacion:
    with request.app.state.cuentas.connection() as con:
        fila = admin.crear_invitacion(con, dueno.id, peticion.usos, peticion.dias_pro, peticion.vence)
    return e.Invitacion(**fila)


@_duena.get("/invitaciones")
def ver_invitaciones(request: Request) -> list[e.Invitacion]:
    with request.app.state.cuentas.connection() as con:
        return [e.Invitacion(**f) for f in admin.invitaciones(con)]


privadas.include_router(_duena)
