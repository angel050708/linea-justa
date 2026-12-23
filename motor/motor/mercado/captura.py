"""Junta los precios de todas las casas en `cuotas_vigentes`. Una casa caída no afecta a las demás."""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta

import httpx
import psycopg

from motor.mercado import kalshi, polymarket
from motor.mercado.nombres import buscar_jugador, clave_jugador

DIAS = 4
# Un precio de la madrugada comparado con uno de ahora inventa ventajas: el mercado se mueve con las bajas del día.
VIGENCIA = timedelta(hours=3)
LIQUIDEZ_MINIMA = 200.0  # dólares, en Polymarket
DIFERENCIA_MAXIMA = 0.10  # entre compra y venta: con más, el precio no dice nada
EXTREMOS = (0.04, 0.96)
log = logging.getLogger(__name__)

Jugada = tuple[int, int | None, str, float | None, str]  # partido, jugador, mercado, línea, lado


@dataclass
class Tablero:
    """Partidos por jugar y planteles, para emparejar lo que publica cada casa."""

    partidos: dict[tuple, dict]
    planteles: dict[int, dict[str, int | None]]

    @classmethod
    def cargar(cls, con: psycopg.Connection, ahora: datetime) -> "Tablero":
        filas = con.execute(
            "select p.id, p.fecha, p.local_id, p.visita_id, l.abrev as local, v.abrev as visita, l.nombre as nombre_local,"
            " v.nombre as nombre_visita from partidos p join equipos l on l.id = p.local_id join equipos v on"
            " v.id = p.visita_id where p.estado = 'programado' and p.inicio > %s and p.inicio < %s",
            (ahora, ahora + timedelta(days=DIAS)),
        ).fetchall()
        equipos = [e for f in filas for e in (f["local_id"], f["visita_id"])]
        jugadores = con.execute("select id, nombre, equipo_id from jugadores where equipo_id = any(%s)", (equipos,)).fetchall()
        planteles = {}
        for f in filas:
            suyos = [j for j in jugadores if j["equipo_id"] in (f["local_id"], f["visita_id"])]
            planteles[f["id"]] = {clave_jugador(j["nombre"]): buscar_jugador(j["nombre"], suyos) for j in suyos}
        return cls({(f["fecha"], f["visita"], f["local"]): f for f in filas}, planteles)

    def jugador(self, partido_id: int, nombre: str) -> int | None:
        return self.planteles[partido_id].get(clave_jugador(nombre))


@dataclass
class Precios:
    casa: str
    filas: dict[Jugada, tuple[float, float | None]]  # cuota y dólares disponibles
    sin_emparejar: set[str]

    def anotar(self, jugada: Jugada, cuota: float | None, disponible: float | None) -> None:
        """Si la misma jugada llega por dos caminos, queda la que más paga."""
        if cuota and cuota > 1 and (jugada not in self.filas or cuota > self.filas[jugada][0]):
            self.filas[jugada] = (round(cuota, 4), disponible)


def _util(compra: float, venta: float) -> bool:
    return venta - compra <= DIFERENCIA_MAXIMA and EXTREMOS[0] <= (compra + venta) / 2 <= EXTREMOS[1]


def de_kalshi(tablero: Tablero) -> Precios:
    precios = Precios("kalshi", {}, set())
    with kalshi.cliente() as c:
        for serie, mercado in kalshi.SERIES.items():
            for m in kalshi.mercados(c, series_ticker=serie, status="open"):
                _anotar_kalshi(precios, tablero, mercado, m)
    return precios


def _anotar_kalshi(precios: Precios, tablero: Tablero, mercado: str, m: dict) -> None:
    evento = kalshi.leer_evento(m["ticker"])
    partido = evento and tablero.partidos.get(evento)
    compra, venta = float(m.get("yes_bid_dollars") or 0), float(m.get("yes_ask_dollars") or 0)
    if not partido or not _util(compra, venta):
        return
    linea, pid = m.get("floor_strike"), partido["id"]
    if mercado in ("ganador", "handicap"):
        siglas = "".join(x for x in m["ticker"].rsplit("-", 1)[1] if x.isalpha())
        siglas = kalshi.ABREV.get(siglas, siglas)
        if siglas not in (partido["local"], partido["visita"]):
            return
        lado = "local" if siglas == partido["local"] else "visita"
        otro = "visita" if lado == "local" else "local"
        si = (pid, None, mercado, None if linea is None else -float(linea), lado)
        no = (pid, None, mercado, None if linea is None else float(linea), otro)
    else:
        jugador = None
        if mercado != "total":
            nombre = m.get("yes_sub_title", "").split(":")[0]
            jugador = tablero.jugador(pid, nombre)
            if jugador is None:
                precios.sin_emparejar.add(nombre)
                return
        si, no = ((pid, jugador, mercado, float(linea), lado) for lado in ("mas", "menos"))
    precios.anotar(si, kalshi.cuota_neta(venta), venta * float(m.get("yes_ask_size_fp") or 0))
    precios.anotar(no, kalshi.cuota_neta(1 - compra), (1 - compra) * float(m.get("yes_bid_size_fp") or 0))


def de_polymarket(tablero: Tablero) -> Precios:
    precios = Precios("polymarket", {}, set())
    with polymarket.cliente() as c:
        for evento in polymarket.eventos(c):
            llave = polymarket.leer_evento(evento.get("slug", ""))
            partido = llave and tablero.partidos.get(llave)
            if not partido:
                continue
            for crudo in evento.get("markets") or []:
                m = polymarket.leer_mercado(crudo)
                if m and (m["liquidez"] is None or m["liquidez"] >= LIQUIDEZ_MINIMA) and _util(m["compra"], m["venta"]):
                    _anotar_polymarket(precios, tablero, partido, m)
    return precios


def _anotar_polymarket(precios: Precios, tablero: Tablero, partido: dict, m: dict) -> None:
    pid, mercado, linea = partido["id"], m["mercado"], m["linea"]
    if mercado != "ganador" and linea is None:
        return
    if mercado in ("ganador", "handicap"):
        nombres = {partido["nombre_local"]: "local", partido["nombre_visita"]: "visita"}
        lado, otro = nombres.get(m["primero"]), nombres.get(m["segundo"])
        if lado is None or otro is None:
            return
        si = (pid, None, mercado, None if mercado == "ganador" else float(linea), lado)
        no = (pid, None, mercado, None if mercado == "ganador" else -float(linea), otro)
    else:
        jugador = None
        if mercado != "total":
            jugador = tablero.jugador(pid, m["nombre"])
            if jugador is None:
                precios.sin_emparejar.add(m["nombre"])
                return
        si, no = ((pid, jugador, mercado, float(linea), lado) for lado in ("mas", "menos"))
    precios.anotar(si, polymarket.cuota_neta(m["venta"]), None)
    precios.anotar(no, polymarket.cuota_neta(1 - m["compra"]), None)


FUENTES: tuple[tuple[str, Callable[[Tablero], Precios]], ...] = (("kalshi", de_kalshi), ("polymarket", de_polymarket))


def capturar(con: psycopg.Connection, ahora: datetime) -> list[int]:
    """Actualiza los precios de los partidos por jugar. Devuelve sus ids."""
    tablero = Tablero.cargar(con, ahora)
    ids = [f["id"] for f in tablero.partidos.values()]
    con.commit()
    if not ids:
        return []
    for casa, leer in FUENTES:
        try:
            precios = leer(tablero)
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            log.warning("%s no respondió bien: %s", casa, type(error).__name__)
            con.execute(
                "insert into capturas (casa, jugadas, cambios, error) values (%s, 0, 0, %s)",
                (casa, type(error).__name__),
            )
        else:
            _guardar(con, precios, ids, ahora)
        con.commit()
    _traer_casas(con, ids, ahora)
    con.commit()
    return ids


def _guardar(con: psycopg.Connection, precios: Precios, ids: list[int], ahora: datetime) -> None:
    con.execute("create temp table if not exists llegada (partido_id bigint, jugador_id integer, mercado text, linea real,"
                " lado text, cuota real, disponible real) on commit delete rows")  # fmt: skip
    with con.cursor().copy("copy llegada from stdin") as copia:
        for (partido, jugador, mercado, linea, lado), (cuota, disponible) in precios.filas.items():
            copia.write_row((partido, jugador, mercado, linea, lado, cuota, disponible))
    igual = ("v.partido_id = l.partido_id and v.jugador_id is not distinct from l.jugador_id and v.mercado = l.mercado"
             " and v.linea is not distinct from l.linea and v.lado = l.lado")  # fmt: skip
    cambios = con.execute(
        "insert into cuotas (partido_id, jugador_id, mercado, linea, lado, casa, cuota, capturada)"  # noqa: S608
        " select l.partido_id, l.jugador_id, l.mercado, l.linea, l.lado, %(casa)s, l.cuota, %(ahora)s from llegada l"
        f" left join cuotas_vigentes v on {igual} and v.casa = %(casa)s"
        " where v.cuota is null or abs(v.cuota - l.cuota) > 0.004 on conflict do nothing",
        {"casa": precios.casa, "ahora": ahora},
    ).rowcount
    con.execute(
        "insert into cuotas_vigentes (partido_id, jugador_id, mercado, linea, lado, casa, cuota, apertura, disponible, vista)"
        " select partido_id, jugador_id, mercado, linea, lado, %s, cuota, cuota, disponible, %s from llegada"
        " on conflict on constraint cuotas_vigentes_jugada do update set cuota = excluded.cuota,"
        " disponible = excluded.disponible, vista = excluded.vista",
        (precios.casa, ahora),
    )
    # Lo que la casa retiró deja de ser un precio vigente.
    con.execute(
        "delete from cuotas_vigentes where casa = %s and partido_id = any(%s) and vista < %s",
        (precios.casa, ids, ahora),
    )
    con.execute(
        "insert into capturas (momento, casa, jugadas, cambios, sin_emparejar) values (%s, %s, %s, %s, %s)",
        (ahora, precios.casa, len(precios.filas), cambios, len(precios.sin_emparejar)),
    )
    log.info("%s: %d jugadas, %d cambios, %d nombres sin emparejar", precios.casa, len(precios.filas), cambios,
             len(precios.sin_emparejar))  # fmt: skip


def _traer_casas(con: psycopg.Connection, ids: list[int], ahora: datetime) -> None:
    """Las casas que llegan por otras vías (The Odds API, Yahoo, DraftKings) escriben en `cuotas`."""
    bolsas = [casa for casa, _ in FUENTES]
    con.execute(
        "with ultimas as (select distinct on (partido_id, jugador_id, mercado, lado, casa) * from cuotas"
        "   where partido_id = any(%(ids)s) and casa <> all(%(bolsas)s) and capturada > %(ahora)s - %(vigencia)s"
        "   order by partido_id, jugador_id, mercado, lado, casa, capturada desc),"
        " fuera as (delete from cuotas_vigentes v where partido_id = any(%(ids)s) and casa <> all(%(bolsas)s)"
        "   and not exists (select 1 from ultimas u where u.partido_id = v.partido_id and u.casa = v.casa"
        "   and u.jugador_id is not distinct from v.jugador_id and u.mercado = v.mercado and u.lado = v.lado"
        "   and u.linea is not distinct from v.linea))"
        " insert into cuotas_vigentes (partido_id, jugador_id, mercado, linea, lado, casa, cuota, apertura, vista)"
        " select partido_id, jugador_id, mercado, linea, lado, casa, cuota, cuota, capturada from ultimas"
        " on conflict on constraint cuotas_vigentes_jugada do update set cuota = excluded.cuota, vista = excluded.vista",
        {"ids": ids, "bolsas": bolsas, "ahora": ahora, "vigencia": VIGENCIA},
    )
