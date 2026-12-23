"""Sesiones de 30 días que se renuevan con el uso. La base guarda solo el sha256 del token."""

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime

from motor.cuentas.planes import Plan, plan_de

_LARGO_TOKEN = 43  # 32 bytes en base64url
# Se renueva como mucho una vez al día, y nunca más allá de 90 días desde que se entró.
_VENCE = "least(now() + interval '30 days', {creada} + interval '90 days')"

PERSONA = (
    "u.id, u.usuario, u.nombre, u.correo, u.rol, u.suspendida, u.creado, u.ultima_visita,"
    " (select max(s.hasta) from suscripciones s where s.usuario_id = u.id and s.hasta > now()) as pro_hasta,"
    " exists(select 1 from suscripciones s where s.usuario_id = u.id and s.desde <= now() and s.hasta > now()) as suscrito"
)


@dataclass(frozen=True)
class Persona:
    id: int
    usuario: str
    nombre: str
    correo: str | None
    rol: str
    suspendida: bool
    creado: datetime
    ultima_visita: datetime | None
    pro_hasta: datetime | None
    suscrito: bool

    @property
    def plan(self) -> Plan:
        return plan_de(self.rol, self.suscrito)


def persona(fila: dict) -> Persona:
    return Persona(**{campo: fila[campo] for campo in Persona.__dataclass_fields__})


def huella(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def crear(con, usuario_id: int) -> tuple[str, datetime]:
    token = secrets.token_urlsafe(32)
    con.execute("delete from sesiones where usuario_id = %s and vence <= now()", (usuario_id,))
    fila = con.execute(
        "insert into sesiones (token_hash, usuario_id, vence) values (%s, %s, now() + interval '30 days') returning vence",
        (huella(token), usuario_id),
    ).fetchone()
    con.execute("update usuarios set ultima_visita = now() where id = %s", (usuario_id,))
    return token, fila["vence"]


def resolver(con, token: str) -> Persona | None:
    if len(token) != _LARGO_TOKEN or not token.isascii():
        return None
    llave = huella(token)
    fila = con.execute(
        f"select {PERSONA}, s.vence < now() + interval '29 days' as renovar"  # noqa: S608
        " from sesiones s join usuarios u on u.id = s.usuario_id"
        " where s.token_hash = %s and s.vence > now() and not u.suspendida",
        (llave,),
    ).fetchone()
    if fila is None:
        return None
    if fila["renovar"]:
        con.execute(f"update sesiones set vence = {_VENCE.format(creada='creada')} where token_hash = %s", (llave,))  # noqa: S608
        con.execute("update usuarios set ultima_visita = now() where id = %s", (fila["id"],))
    return persona(fila)


def revocar(con, token: str) -> None:
    con.execute("delete from sesiones where token_hash = %s", (huella(token),))


def revocar_de(con, usuario_id: int) -> None:
    con.execute("delete from sesiones where usuario_id = %s", (usuario_id,))
