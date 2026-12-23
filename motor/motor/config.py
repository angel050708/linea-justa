import logging
import os
from pathlib import Path
from zoneinfo import ZoneInfo

# httpx registra cada URL completa, incluidas las firmadas y las que llevan clave.
logging.getLogger("httpx").setLevel(logging.WARNING)

ESTE = ZoneInfo("America/New_York")
DATOS = Path(os.environ.get("DATOS_DIR", "datos"))
CRUDOS = DATOS / "crudos"
MODELOS = DATOS / "modelos"

PRIMERA_TEMPORADA = 2019  # Antes no existe el reporte oficial de lesiones.
BASE = ("pts", "reb", "ast", "fg3", "stl", "blk", "tov")
COMBINADAS = {"pra": ("pts", "reb", "ast"), "pr": ("pts", "reb"), "pa": ("pts", "ast"), "ra": ("reb", "ast")}
ESTADISTICAS = BASE + tuple(COMBINADAS)
