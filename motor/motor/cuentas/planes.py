"""Única fuente de lo que incluye cada plan (docs/producto.md). Funciones puras."""

from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

Plan = Literal["gratis", "pro"]
Funcion = Literal["tu_casa", "sugerir", "escenario", "seguir"]
FUNCIONES: tuple[Funcion, ...] = ("tu_casa", "sugerir", "escenario", "seguir")
HONDURAS = ZoneInfo("America/Tegucigalpa")


@dataclass(frozen=True)
class Limites:
    """None = sin límite."""

    picks: dict[str, int] | None  # por tipo y día
    parlay_cuota: float | None  # solo el parlay del día que paga esto
    lineas_cuotas: int | None
    movimiento: bool
    usos: dict[Funcion, int | None]
    boletas_abiertas: int
    prob_en_vivo: bool


GRATIS = Limites(
    picks={"valor": 1, "referencia": 2, "arriesgado": 1},
    parlay_cuota=2.0,
    lineas_cuotas=5,
    movimiento=False,
    usos={"tu_casa": 3, "sugerir": 2, "escenario": 1, "seguir": 10},
    boletas_abiertas=3,
    prob_en_vivo=False,
)
PRO = Limites(
    picks=None,
    parlay_cuota=None,
    lineas_cuotas=None,
    movimiento=True,
    usos={"tu_casa": None, "sugerir": None, "escenario": None, "seguir": None},
    boletas_abiertas=100,
    prob_en_vivo=True,
)


def limites(plan: Plan) -> Limites:
    return PRO if plan == "pro" else GRATIS


def plan_de(rol: str, con_suscripcion: bool) -> Plan:
    return "pro" if rol == "dueno" or con_suscripcion else "gratis"


def dia_de_uso(ahora: datetime) -> date:
    """Los límites diarios se reinician a medianoche de Honduras."""
    return ahora.astimezone(HONDURAS).date()
