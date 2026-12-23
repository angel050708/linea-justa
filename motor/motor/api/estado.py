"""Estado de las corridas y del modelo."""

from datetime import UTC, datetime
from importlib import import_module

from motor.api import comun
from motor.api import esquemas as e


def _proxima_corrida() -> datetime | None:
    """La sabe el programador de la tubería, si la publica."""
    try:
        programador = import_module("motor.tuberia.programador")
    except ImportError:
        return None
    funcion = getattr(programador, "proxima_corrida", None)
    return funcion(datetime.now(UTC)) if funcion else None


def estado(con) -> e.Estado:
    corrida = con.execute("select inicio, fin, estado from corridas order by inicio desc, id desc limit 1").fetchone()
    modelo = con.execute("select version, entrenado_en, datos_hasta from modelos where activo").fetchone() or {}
    fuentes = con.execute(
        "select fuentes from corridas where fuentes <> '[]'::jsonb order by inicio desc, id desc limit 1"
    ).fetchone()
    props = con.execute(
        "select exists(select 1 from cuotas_vigentes c join partidos p on p.id = c.partido_id"
        " where c.jugador_id is not null and p.estado = 'programado' and p.inicio > now()) as hay"
    ).fetchone()
    return e.Estado(
        ultima_corrida=e.Corrida(**corrida) if corrida else None,
        proxima_corrida=_proxima_corrida(),
        version_modelo=modelo.get("version"),
        entrenado_en=modelo.get("entrenado_en"),
        datos_hasta=modelo.get("datos_hasta"),
        props_con_cuotas=props["hay"],
        cuotas_actualizadas=comun.ultima_captura(con),
        fuentes=fuentes["fuentes"] if fuentes else [],
    )
