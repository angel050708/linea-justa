"""Contraseñas con scrypt, en el formato `scrypt$N$r$p$sal$hash` (base64url sin relleno)."""

import base64
import hashlib
import hmac
import os
import threading
import unicodedata
from contextlib import contextmanager
from functools import cache

from motor.cuentas import errores

N, R, P, LARGO = 32768, 8, 1, 32
MINIMO, MAXIMO = 10, 128
# Lo que debe quedar de la contraseña al quitarle el nombre de usuario. Con usuarios cortos la coincidencia suele ser casual.
PROPIO = 8
_COMUNES = frozenset(
    "1234567890 12345678910 123456789a 1234567890a qwertyuiop qwerty12345 password123 password1234 contrasena contraseña"
    " contrasena1 contraseña1 contrasena123 contraseña123 iloveyou123 abc1234567 1q2w3e4r5t 0987654321 1111111111"
    " 0000000000 honduras123 honduras2026 lakers12345 baloncesto basketball basketball1 administrador".split()
)
# scrypt usa 32 MB cada vez: dos a la vez y una cola corta.
_en_curso = threading.BoundedSemaphore(2)
_en_cola = threading.BoundedSemaphore(10)


@contextmanager
def _turno():
    if not _en_cola.acquire(blocking=False):
        raise errores.ocupado()
    try:
        if not _en_curso.acquire(timeout=5):
            raise errores.ocupado()
        try:
            yield
        finally:
            _en_curso.release()
    finally:
        _en_cola.release()


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def _desde_b64(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def _derivar(clave: str, sal: bytes, n: int, r: int, p: int, largo: int) -> bytes:
    with _turno():
        # Una tilde puede llegar como una letra o como dos: la contraseña es la misma.
        return hashlib.scrypt(unicodedata.normalize("NFKC", clave).encode(), salt=sal, n=n, r=r, p=p, maxmem=2**26, dklen=largo)


def cifrar(clave: str) -> str:
    sal = os.urandom(16)
    return f"scrypt${N}${R}${P}${_b64(sal)}${_b64(_derivar(clave, sal, N, R, P, LARGO))}"


def verificar(clave: str, guardada: str) -> bool:
    try:
        nombre, n, r, p, sal, esperado = guardada.split("$")
        sal, esperado = _desde_b64(sal), _desde_b64(esperado)
        if nombre != "scrypt" or not esperado:
            return False
        return hmac.compare_digest(_derivar(clave, sal, int(n), int(r), int(p), len(esperado)), esperado)
    except ValueError:
        return False


@cache
def _de_relleno() -> str:
    return cifrar(_b64(os.urandom(24)))


def gastar_igual(clave: str) -> None:
    """Cuando la cuenta no existe, se trabaja lo mismo para que el tiempo no la delate."""
    verificar(clave, _de_relleno())


def revisar_nueva(clave: str, usuario: str) -> None:
    if not MINIMO <= len(clave) <= MAXIMO:
        raise errores.invalido("clave_debil", f"La contraseña necesita entre {MINIMO} y {MAXIMO} caracteres.")
    baja = clave.lower()
    if baja in _COMUNES or len(baja.replace(usuario.lower(), "")) < PROPIO or len(set(baja)) < 4:
        raise errores.invalido("clave_debil", "Esa contraseña es demasiado fácil de adivinar.")
