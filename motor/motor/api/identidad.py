"""Quién está llamando. La clave interna identifica a la web; el token de X-Sesion, a la persona."""

from typing import Annotated

from fastapi import Depends, Request

from motor.cuentas import errores, sesiones
from motor.cuentas.sesiones import Persona


def token_de(request: Request) -> str:
    return request.headers.get("x-sesion", "")


def ip_de(request: Request) -> str:
    """La pone la web, que es la única que llega hasta aquí."""
    return request.headers.get("x-ip", "")[:64] or "desconocida"


def persona_actual(request: Request) -> Persona:
    if token := token_de(request):
        with request.app.state.cuentas.connection() as con:
            if persona := sesiones.resolver(con, token):
                return persona
    raise errores.sin_sesion()


Quien = Annotated[Persona, Depends(persona_actual)]


def solo_dueno(quien: Quien) -> Persona:
    if quien.rol != "dueno":
        raise errores.prohibido()
    return quien


Dueno = Annotated[Persona, Depends(solo_dueno)]
