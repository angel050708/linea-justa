"""Emparejar nombres de equipos y jugadores entre fuentes."""

import re
import unicodedata
from collections.abc import Iterable

_SUFIJOS = {"jr", "sr", "ii", "iii", "iv", "v"}
_SIN_DESCOMPOSICION = str.maketrans({"ø": "o", "đ": "d", "ł": "l", "ß": "ss", "æ": "ae", "ı": "i"})


def normalizar(texto: str) -> str:
    """Minúsculas sin acentos ni puntuación: "P.J. O'Neal-Smith" -> "pj oneal smith"."""
    descompuesto = unicodedata.normalize("NFKD", texto.lower().translate(_SIN_DESCOMPOSICION))
    plano = "".join(c for c in descompuesto if not unicodedata.combining(c))
    plano = re.sub(r"[.'’`]", "", plano)
    return " ".join(re.sub(r"[^a-z0-9]+", " ", plano).split())


def clave_jugador(nombre: str) -> str:
    """Como normalizar, pero sin Jr., II, III."""
    partes = normalizar(nombre).split()
    while len(partes) > 1 and partes[-1] in _SUFIJOS:
        partes.pop()
    return " ".join(partes)


def es_equipo(nombre_externo: str, apodo: str) -> bool:
    """El apodo ("Clippers", "Trail Blazers") identifica al equipo; la ciudad cambia según la fuente."""
    externo, propio = normalizar(nombre_externo).split(), normalizar(apodo).split()
    return bool(externo and propio) and externo[-1] == propio[-1]


def buscar_jugador(nombre: str, jugadores: Iterable[dict]) -> int | None:
    """Id del único jugador con ese nombre; None si no hay o si hay más de uno."""
    clave = clave_jugador(nombre)
    ids = [j["id"] for j in jugadores if clave_jugador(j["nombre"]) == clave]
    return ids[0] if len(ids) == 1 else None
