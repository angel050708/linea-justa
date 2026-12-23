"""Sigue los partidos en juego. Uso: python -m motor.tuberia.vivo [--una-vez]"""

import json
import logging
import re
import signal
import sys
import threading
from datetime import UTC, datetime, timedelta

import httpx
import psycopg

from motor.bd.conexion import conectar
from motor.mercado import envivo, kalshi
from motor.mercado.nombres import clave_jugador
from motor.modelos import vivo as modelo
from motor.picks.boletas import liquidar_boletas

CADA = 15.0
ANTES, DESPUES = timedelta(minutes=40), timedelta(hours=6)
SIN_PARTIDOS = 300.0
ATRASO = 180  # segundos sin noticias con el reloj corriendo
log = logging.getLogger(__name__)
_CAMPOS = {
    "min": "minutes", "pts": "points", "reb": "rebounds", "ast": "assists", "fg3": "three_points_made", "stl": "steals",
    "blk": "blocks", "tov": "turnovers", "faltas": "personal_fouls", "tiros_metidos": "field_goals_made",
    "tiros_intentados": "field_goals_attempted",
}  # fmt: skip


class Seguidor:
    def __init__(self) -> None:
        self.hitos: dict[tuple, dict] = {}
        self.hitos_de: datetime | None = None
        self.jugadores: dict[str, int] | None = None
        self.sin_nombre: set[str] = set()

    def vuelta(self, con: psycopg.Connection, c: httpx.Client, ahora: datetime) -> int:
        """Actualiza los partidos en juego. Devuelve cuántos siguen abiertos."""
        activos = con.execute(
            "select p.id, p.fecha, p.inicio, p.local_id, p.visita_id, l.abrev as local, v.abrev as visita from partidos p"
            " join equipos l on l.id = p.local_id join equipos v on v.id = p.visita_id"
            " left join vivo_partidos x on x.partido_id = p.id"
            " where p.inicio between %s and %s and coalesce(x.estado, '') <> 'final' order by p.inicio",
            (ahora - DESPUES, ahora + ANTES),
        ).fetchall()
        con.commit()
        if activos and (self.hitos_de is None or ahora - self.hitos_de > timedelta(minutes=30)):
            self.hitos, self.hitos_de = envivo.hitos(c, ahora - timedelta(hours=12)), ahora
        abiertos = 0
        for p in activos:
            hito = self.hitos.get((p["fecha"], p["visita"], p["local"]))
            if hito is None:
                continue
            try:
                estado = self._partido(con, c, p, hito, ahora)
                con.commit()
                abiertos += estado != "final"
            except (httpx.HTTPError, KeyError, TypeError, ValueError, psycopg.Error) as error:
                con.rollback()
                abiertos += 1
                log.warning("partido %s: %s", p["id"], type(error).__name__)
        return abiertos

    def _partido(self, con, c, p: dict, ids: dict, ahora: datetime) -> str:
        hito = ids["id"]
        d = envivo.marcador(c, hito)
        estado = envivo.ESTADOS.get(d.get("status") or "", "programado")
        periodos = envivo.periodos(c, hito) if estado != "programado" else []
        fila = {
            "partido_id": p["id"], "hito": hito, "estado": estado, "periodo": int(d.get("period") or 0),
            "reloj": d.get("period_remaining_time") or "", "puntos_local": int(d.get("home_points") or 0),
            "puntos_visita": int(d.get("away_points") or 0), "posesion": {"home": "local", "away": "visita"}.get(d.get("possession")),
            "ultima_jugada": None, "por_periodo": json.dumps(envivo.por_periodo(periodos)), "actualizado": ahora,
            "atrasado": bool(d.get("live_data_delayed")) or (
                estado == "en_vivo" and not d.get("last_event_is_timeout")
                and ahora.timestamp() - (d.get("last_updated_ts") or 0) > ATRASO),
        }  # fmt: skip
        ultimas = envivo.jugadas(periodos)
        equipos = {ids["local"]: (p["local_id"], p["local"]), ids["visita"]: (p["visita_id"], p["visita"])}
        for j in ultimas:
            # Un tiempo oficial no es de nadie y llega con el equipo vacío.
            j["equipoId"], abrev = equipos.get(j.pop("equipo") or "", (None, None))
            if abrev:  # La fuente usa otras siglas: GSW por GS, WAS por WSH.
                j["texto"] = re.sub(r"^[A-Z]{2,3}(?= falla)", abrev, j["texto"])
        fila["ultima_jugada"] = ultimas[0]["texto"] if ultimas else None
        fila["jugadas"] = json.dumps(ultimas)
        base = con.execute(
            "select coalesce(margen_final, margen) as margen, coalesce(total_final, total) as total, sigma_margen, sigma_total"
            " from proyecciones_partido where partido_id = %s", (p["id"],)
        ).fetchone()  # fmt: skip
        falta = modelo.restante(fila["periodo"], fila["reloj"], estado)
        fila["prob_local"] = modelo.prob_partido("ganador", "local", None, fila, base, falta) if base else None
        columnas = list(fila)
        con.execute(
            f"insert into vivo_partidos ({', '.join(columnas)}) values ({', '.join(['%s'] * len(columnas))})"  # noqa: S608
            f" on conflict (partido_id) do update set {', '.join(f'{x} = excluded.{x}' for x in columnas[1:])}",
            [fila[x] for x in columnas],
        )
        quintetos = envivo.quintetos(periodos, fila["periodo"]) if estado == "en_vivo" else None
        self._jugadores(con, c, p, fila, d.get("player_stats") or {}, falta, quintetos)
        if estado == "final":
            liquidar_boletas(con, [p["id"]])
        return estado

    def _identificar(self, con, c, externos: list[str], p: dict) -> dict[str, int]:
        if self.jugadores is None:
            self.jugadores = {f["externo"]: f["jugador_id"] for f in con.execute("select * from jugadores_externos")}
        faltan = [x for x in externos if x not in self.jugadores and x not in self.sin_nombre]
        if faltan:
            plantel = con.execute(
                "select id, nombre from jugadores where equipo_id = any(%s)", ([p["local_id"], p["visita_id"]],)
            ).fetchall()
            claves: dict[str, list[int]] = {}
            for j in plantel:
                claves.setdefault(clave_jugador(j["nombre"]), []).append(j["id"])
            for externo, nombre in envivo.nombres(c, faltan).items():
                ids = claves.get(clave_jugador(nombre), [])
                if len(ids) == 1:
                    self.jugadores[externo] = ids[0]
                    con.execute("insert into jugadores_externos (externo, jugador_id) values (%s, %s) on conflict do nothing",
                                (externo, ids[0]))  # fmt: skip
            self.sin_nombre |= {x for x in faltan if x not in self.jugadores}
        return self.jugadores

    @staticmethod
    def _en_cancha(con, p: dict, vivo: dict, quintetos: dict | None, titulares: dict[int, set[int]]) -> dict[int, set[int]]:
        """Equipo -> sus cinco en cancha. Falta el equipo del que no se sabe con certeza."""
        if quintetos is None:
            empieza = vivo["estado"] == "en_vivo" and vivo["periodo"] == 1
            return {equipo: cinco for equipo, cinco in titulares.items() if len(cinco) == 5} if empieza else {}
        salida = {}
        for lado, equipo in (("local", p["local_id"]), ("visita", p["visita_id"])):
            claves: dict[str, list[int]] = {}
            for j in con.execute("select id, nombre from jugadores where equipo_id = %s", (equipo,)):
                claves.setdefault(clave_jugador(j["nombre"]), []).append(j["id"])
            hallados = [claves.get(clave_jugador(nombre), []) for nombre in quintetos[lado]]
            if len(hallados) == 5 and all(len(ids) == 1 for ids in hallados):
                salida[equipo] = {ids[0] for ids in hallados}
        return salida

    def _jugadores(self, con, c, p: dict, vivo: dict, crudos: dict, falta: float, quintetos: dict | None) -> None:
        if not crudos:
            return
        ids = self._identificar(con, c, list(crudos), p)
        presentes = {ids[x]: v for x, v in crudos.items() if x in ids}
        filas_equipo = con.execute("select id, equipo_id from jugadores where id = any(%s)", (list(presentes),))
        equipos = {f["id"]: f["equipo_id"] for f in filas_equipo}
        titulares: dict[int, set[int]] = {}
        for jugador, v in presentes.items():
            if v.get("starter"):
                titulares.setdefault(equipos[jugador], set()).add(jugador)
        cancha = self._en_cancha(con, p, vivo, quintetos, titulares)
        props: dict[int, dict] = {}
        for f in con.execute(
            "select jugador_id, estadistica, minutos, pmf from proyecciones where partido_id = %s and estadistica = any(%s)",
            (p["id"], ["pts", "reb", "ast", "fg3"]),
        ):
            props.setdefault(f["jugador_id"], {})[f["estadistica"]] = f
        filas = []
        for jugador, v in presentes.items():
            x = {k: float(v.get(o) or 0) for k, o in _CAMPOS.items()}
            jugo = x["min"] > 0 or any(x[k] for k in ("pts", "reb", "ast", "faltas"))
            cinco = cancha.get(equipos[jugador])
            en_cancha = None if cinco is None else jugador in cinco
            if not jugo and not v.get("starter") and not en_cancha:
                continue
            final = {
                s: round(x[s] + modelo.proyectar(prop, x[s], x, vivo, falta)[0], 1) for s, prop in props.get(jugador, {}).items()
            }
            filas.append((p["id"], jugador, equipos[jugador], bool(v.get("starter")), en_cancha, x["min"],
                          *(int(x[k]) for k in list(_CAMPOS)[1:]), json.dumps(final) if len(final) == 4 else None))  # fmt: skip
        campos = ["partido_id", "jugador_id", "equipo_id", "titular", "en_cancha", *_CAMPOS, "proyeccion"]
        with con.cursor() as cursor:
            cursor.executemany(
                f"insert into vivo_jugadores ({', '.join(campos)}) values ({', '.join(['%s'] * len(campos))})"  # noqa: S608
                " on conflict (partido_id, jugador_id) do update set "
                + ", ".join(f"{k} = excluded.{k}" for k in campos[2:]), filas,
            )  # fmt: skip


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    parar = threading.Event()
    for senal in (signal.SIGTERM, signal.SIGINT):
        signal.signal(senal, lambda *_: parar.set())
    seguidor, antes = Seguidor(), -1
    while not parar.is_set():
        inicio = datetime.now(UTC)
        try:
            with conectar() as con, kalshi.cliente() as c:
                abiertos = seguidor.vuelta(con, c, inicio)
        except (psycopg.Error, httpx.HTTPError) as error:
            log.warning("vuelta fallida: %s", type(error).__name__)
            abiertos = max(antes, 0)
        if abiertos != antes:
            log.info("partidos abiertos: %d", abiertos)
            antes = abiertos
        if "--una-vez" in sys.argv:
            return
        gastado = (datetime.now(UTC) - inicio).total_seconds()
        parar.wait(max(1.0, (CADA if abiertos else SIN_PARTIDOS) - gastado))


if __name__ == "__main__":
    main()
