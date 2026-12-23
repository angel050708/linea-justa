"""Horario del sistema, en hora del Este. Uso: python -m motor.tuberia.programador [--una-vez] [--entrenar | --precios]

Corridas completas a horas fijas y, entre ellas, una captura de precios cada media hora.
"""

import logging
import signal
import sys
import threading
from datetime import UTC, date, datetime, time, timedelta

from motor.bd.conexion import conectar
from motor.config import ESTE

HORAS = (time(8, 0), time(10, 15), time(13, 0), time(16, 0), time(18, 15))
PRECIOS_DESDE, PRECIOS_HASTA, PRECIOS_CADA = time(11, 0), time(23, 0), 30  # minutos
DIA_ENTRENAMIENTO = 0  # lunes, en la primera corrida
REINTENTO = timedelta(minutes=20)
log = logging.getLogger(__name__)


def _del_dia(dia: date, horas) -> list[datetime]:
    return [datetime.combine(dia, h, ESTE) for h in horas]


def _horas_de_precios() -> list[time]:
    desde, hasta = (h.hour * 60 + h.minute for h in (PRECIOS_DESDE, PRECIOS_HASTA))
    return [time(m // 60, m % 60) for m in range(desde, hasta + 1, PRECIOS_CADA)]


def _proxima(ahora: datetime, horas) -> datetime:
    dia = ahora.astimezone(ESTE).date()
    futuras = [m for d in (dia, dia + timedelta(days=1)) for m in _del_dia(d, horas) if m > ahora]
    return min(futuras).astimezone(UTC)


def proxima_corrida(ahora: datetime) -> datetime:
    return _proxima(ahora, HORAS)


def proxima_tarea(ahora: datetime) -> tuple[datetime, str]:
    """Si coinciden, la corrida completa: ya incluye los precios."""
    completa, precios = proxima_corrida(ahora), _proxima(ahora, _horas_de_precios())
    return (completa, "completa") if completa <= precios else (precios, "precios")


def toca_entrenar(momento: datetime) -> bool:
    local = momento.astimezone(ESTE)
    return local.weekday() == DIA_ENTRENAMIENTO and local.time().replace(second=0, microsecond=0) == HORAS[0]


def _hace_falta_ahora() -> bool:
    """Al arrancar: corre si la última corrida buena es de antes del último horario."""
    with conectar() as con:
        fila = con.execute("select max(inicio) as m from corridas where estado = 'ok'").fetchone()
    return fila["m"] is None or datetime.now(UTC) - fila["m"] > timedelta(hours=14)


def _ejecutar(tarea: str, entrenar: bool = False) -> bool:
    try:  # Los modelos se cargan solo cuando toca.
        if tarea == "precios":
            from motor.tuberia.precios import refrescar

            refrescar()
        else:
            from motor.tuberia.diaria import correr

            correr(reentrenar=entrenar)
        return True
    except Exception:
        log.exception("la tarea %s falló", tarea)
        return False


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    if "--una-vez" in sys.argv:
        tarea = "precios" if "--precios" in sys.argv else "completa"
        sys.exit(0 if _ejecutar(tarea, "--entrenar" in sys.argv) else 1)
    parar = threading.Event()
    for senal in (signal.SIGTERM, signal.SIGINT):
        signal.signal(senal, lambda *_: parar.set())
    if _hace_falta_ahora():
        _ejecutar("completa")
    while not parar.is_set():
        momento, tarea = proxima_tarea(datetime.now(UTC))
        log.info("próxima tarea: %s a las %s", tarea, momento.isoformat())
        if parar.wait((momento - datetime.now(UTC)).total_seconds()):
            break
        entrenar = tarea == "completa" and toca_entrenar(momento)
        # Los precios se reintentan solos en media hora; una corrida completa no puede esperar tanto.
        if not _ejecutar(tarea, entrenar) and tarea == "completa" and not parar.wait(REINTENTO.total_seconds()):
            _ejecutar(tarea, entrenar)


if __name__ == "__main__":
    main()
