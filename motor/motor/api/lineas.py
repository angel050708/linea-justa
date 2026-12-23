"""Evalúa las cuotas que el usuario pega de su casa. No guarda nada ni registra el texto."""

from dataclasses import asdict
from datetime import date
from importlib import import_module

from motor.api import comun
from motor.api import esquemas as e
from motor.mercado.texto import Fila, interpretar

_PARTIDOS = "select id from partidos where fecha = %s and estado = 'programado' and inicio > now()"


def _nomina(con, fecha: date) -> tuple[list[dict], list[dict]]:
    """Jugadores y equipos de los partidos sin empezar."""
    equipos = con.execute(
        "select eq.id, eq.abrev, eq.nombre, eq.ciudad, p.id as partido_id, eq.id = p.local_id as es_local"  # noqa: S608
        f" from partidos p join equipos eq on eq.id in (p.local_id, p.visita_id) where p.id in ({_PARTIDOS})",
        (fecha,),
    ).fetchall()
    partido_de = {eq["id"]: eq["partido_id"] for eq in equipos}
    jugadores = con.execute(
        "select id, nombre, posicion, equipo_id, dorsal from jugadores where equipo_id = any(%s)", (list(partido_de),)
    ).fetchall()
    return [{**j, "partido_id": partido_de[j["equipo_id"]]} for j in jugadores], equipos


def evaluar(con, peticion: e.PeticionLineas) -> e.LineasEvaluadas:
    fecha = peticion.fecha or comun.fecha_con_partidos_por_jugar(con)
    jugadores, equipos = _nomina(con, fecha)
    filas, rechazos = interpretar(peticion.texto, jugadores, equipos)
    rechazados = [e.Rechazo(**asdict(r)) for r in rechazos]
    lineas = []
    if filas:
        evaluador = import_module("motor.mercado.evaluar").Evaluador(con, sorted({f.partido_id for f in filas}))
        por_id = {j["id"]: j for j in jugadores}
        enfrentamientos = _enfrentamientos(equipos)
        for fila in filas:
            resultado = _evaluar_fila(evaluador, fila)
            if isinstance(resultado, str):
                rechazados.append(e.Rechazo(texto=fila.texto, motivo=resultado))
                continue
            jugador = por_id.get(fila.jugador_id)
            lineas.append(
                e.LineaPropia(
                    **asdict(fila),
                    **resultado,
                    enfrentamiento=enfrentamientos[fila.partido_id],
                    jugador=e.JugadorBreve(**jugador) if jugador else None,
                )
            )
    return e.LineasEvaluadas(lineas=lineas, no_reconocidas=rechazados)


def _evaluar_fila(evaluador, fila: Fila) -> dict | str:
    try:
        resultado = evaluador.evaluar(fila.partido_id, fila.jugador_id, fila.mercado, fila.lado, fila.linea, fila.cuota)
    except ValueError:
        return "Esa línea o ese lado no son posibles."
    except LookupError:
        resultado = None
    if resultado is None:
        return "No hay proyección para esa jugada."
    campos = ("prob_modelo", "prob_mercado", "prob_final", "cuota_minima", "ev", "fraccion_banca")
    return {c: resultado[c] for c in campos}


def _enfrentamientos(equipos: list[dict]) -> dict[int, str]:
    lados = {(eq["partido_id"], eq["es_local"]): eq["abrev"] for eq in equipos}
    return {partido: f"{lados[(partido, False)]} @ {lados[(partido, True)]}" for partido, _ in lados}
