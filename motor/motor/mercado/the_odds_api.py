"""Cuotas de props por jugador desde The Odds API v4. Sin ODDS_API_KEY no hace nada."""

import logging
import os
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta

import httpx
import psycopg

from motor.mercado import presupuesto
from motor.mercado.nombres import buscar_jugador, es_equipo

URL = "https://api.the-odds-api.com/v4/sports/basketball_nba"
MERCADOS = {"player_points": "pts", "player_rebounds": "reb", "player_assists": "ast", "player_threes": "fg3"}
LADOS = {"Over": "mas", "Under": "menos"}
TOLERANCIA_INICIO = timedelta(hours=6)
log = logging.getLogger(__name__)


class _SinClave(logging.Filter):
    """httpx registra cada URL completa, y la clave va en la URL."""

    def filter(self, registro: logging.LogRecord) -> bool:
        return "apiKey" not in registro.getMessage()


logging.getLogger("httpx").addFilter(_SinClave())


def capturar(
    con: psycopg.Connection, partidos: Sequence, *, cliente: httpx.Client | None = None, ahora: datetime | None = None
) -> int:
    """Guarda en `cuotas` las props de los partidos que alcance el presupuesto. Devuelve filas nuevas.

    `partidos` son ids o filas con "id". Si la conexión llega sin transacción abierta, cada partido
    queda confirmado al momento, para no perder la cuenta de créditos gastados.
    """
    clave = os.environ.get("ODDS_API_KEY", "").strip()
    if not clave:
        return 0
    ahora = ahora or datetime.now(UTC)
    propia = con.info.transaction_status == psycopg.pq.TransactionStatus.IDLE
    proximos = _proximos(con, partidos, ahora)
    regiones = os.environ.get("ODDS_API_REGIONES", "us")
    costo = len(MERCADOS) * len(regiones.split(","))
    mensuales = int(os.environ.get("ODDS_API_CREDITOS_MES") or 500)
    cupo = presupuesto.disponibles_hoy(mensuales, *presupuesto.leer_uso(con, ahora), ahora, costo)
    elegidos = proximos[: cupo // costo]
    jugadores = _jugadores(con, elegidos)
    if propia:
        con.commit()
    if not elegidos:
        return 0

    propio = cliente is None
    cliente = cliente or httpx.Client(timeout=20, transport=httpx.HTTPTransport(retries=2))
    try:
        parametros = {"apiKey": clave, "regions": regiones, "markets": ",".join(MERCADOS), "oddsFormat": "decimal"}
        return _capturar_eventos(con, cliente, elegidos, jugadores, parametros, costo, ahora)
    finally:
        if propio:
            cliente.close()


def _proximos(con, partidos: Sequence, ahora: datetime) -> list[dict]:
    ids = [p["id"] if isinstance(p, Mapping) else int(p) for p in partidos]
    return con.execute(
        "select p.id, p.inicio, p.local_id, p.visita_id, l.nombre as local, v.nombre as visita"
        " from partidos p join equipos l on l.id = p.local_id join equipos v on v.id = p.visita_id"
        " where p.id = any(%s) and p.estado = 'programado' and p.inicio > %s order by p.inicio, p.id",
        (ids, ahora),
    ).fetchall()


def _jugadores(con, partidos: list[dict]) -> list[dict]:
    equipos = [e for p in partidos for e in (p["local_id"], p["visita_id"])]
    return con.execute("select id, nombre, equipo_id from jugadores where equipo_id = any(%s)", (equipos,)).fetchall()


def _pedir(cliente: httpx.Client, ruta: str, parametros: dict) -> httpx.Response | None:
    try:
        respuesta = cliente.get(f"{URL}/{ruta}", params=parametros)
        respuesta.raise_for_status()
        return respuesta
    except httpx.HTTPStatusError as error:
        log.warning("The Odds API respondió %s", error.response.status_code)
    except httpx.HTTPError as error:
        # El texto del error lleva la URL con la clave: solo se registra el tipo.
        log.warning("The Odds API no respondió: %s", type(error).__name__)
    return None


def _json(respuesta: httpx.Response | None):
    if respuesta is None:
        return None
    try:
        return respuesta.json()
    except ValueError:
        log.warning("The Odds API devolvió una respuesta que no es JSON")
        return None


def _capturar_eventos(con, cliente, partidos, jugadores, parametros, costo, ahora) -> int:
    # Pedir la lista de eventos no gasta créditos.
    eventos = _json(_pedir(cliente, "events", {"apiKey": parametros["apiKey"]}))
    if not isinstance(eventos, list):
        return 0
    total, sin_emparejar = 0, 0
    for partido in partidos:
        evento = _evento_de(partido, eventos)
        if evento is None:
            continue
        respuesta = _pedir(cliente, f"events/{evento}/odds", parametros)
        if respuesta is None:
            continue
        datos = _json(respuesta)
        try:
            filas, omitidos = _filas(partido, datos or {}, jugadores, ahora)
        except (KeyError, TypeError, AttributeError):
            log.warning("Formato inesperado en las cuotas del partido %s", partido["id"])
            filas, omitidos = [], 0
        sin_emparejar += omitidos
        total += _guardar(con, filas, respuesta.headers, costo, ahora)
    log.info("cuotas de props: %d filas nuevas, %d nombres sin emparejar", total, sin_emparejar)
    return total


def _evento_de(partido: dict, eventos: list[dict]) -> str | None:
    for evento in eventos:
        try:
            inicio = datetime.fromisoformat(evento["commence_time"])
            if (
                abs(inicio - partido["inicio"]) <= TOLERANCIA_INICIO
                and es_equipo(evento["home_team"], partido["local"])
                and es_equipo(evento["away_team"], partido["visita"])
            ):
                return str(evento["id"])
        except (KeyError, TypeError, ValueError):
            continue
    return None


def _filas(partido: dict, datos: dict, jugadores: list[dict], ahora: datetime) -> tuple[list, int]:
    equipos = (partido["local_id"], partido["visita_id"])
    plantel = [j for j in jugadores if j["equipo_id"] in equipos]
    filas, omitidos = [], set()
    for casa in datos.get("bookmakers", []):
        for mercado in casa.get("markets", []):
            estadistica = MERCADOS.get(mercado.get("key"))
            for resultado in mercado.get("outcomes", []):
                lado, linea = LADOS.get(resultado.get("name")), resultado.get("point")
                cuota, nombre = resultado.get("price"), resultado.get("description")
                if not (estadistica and lado and nombre and linea is not None and cuota and cuota > 1):
                    continue
                jugador = buscar_jugador(nombre, plantel)
                if jugador is None:
                    omitidos.add(nombre)
                    continue
                filas.append((partido["id"], jugador, estadistica, linea, lado, casa["key"], cuota, ahora))
    return filas, len(omitidos)


def _guardar(con, filas: list, cabeceras: httpx.Headers, costo: int, ahora: datetime) -> int:
    gastado = _entero(cabeceras.get("x-requests-last"))
    try:
        with con.transaction():
            presupuesto.anotar_uso(
                con,
                costo if gastado is None else gastado,
                _entero(cabeceras.get("x-requests-remaining")),
                ahora,
            )
        with con.transaction(), con.cursor() as cursor:
            cursor.executemany(
                "insert into cuotas"
                " (partido_id, jugador_id, mercado, linea, lado, casa, cuota, capturada)"
                " values (%s, %s, %s, %s, %s, %s, %s, %s) on conflict do nothing",
                filas,
            )
            return max(cursor.rowcount, 0)
    except psycopg.Error as error:
        log.warning("No se pudieron guardar las cuotas: %s", type(error).__name__)
        return 0


def _entero(texto: str | None) -> int | None:
    try:
        return int(float(texto))
    except (TypeError, ValueError):
        return None
