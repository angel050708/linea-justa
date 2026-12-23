"""Marcador, estadísticas y jugada a jugada en vivo desde Kalshi. Solo lectura, sin clave."""

import logging
import re
from collections.abc import Iterable
from datetime import datetime

import httpx

from motor.mercado import kalshi

log = logging.getLogger(__name__)
ESTADOS = {"scheduled": "programado", "inprogress": "en_vivo", "halftime": "descanso", "closed": "final", "complete": "final"}
NOMBRE = r"([A-Z][\w.'’\- ]*?)"
TIRO = {"two-point shot": "canasta de dos", "three-point shot": "triple", "free throw": "tiro libre"}
FRASES = (
    (rf"^{NOMBRE} makes a (two-point shot|three-point shot)(?: \({NOMBRE} assists\))?\.$", "canasta"),
    (rf"^{NOMBRE} misses a (two-point shot|three-point shot)(?: \(blocked by {NOMBRE}\))?\.$", "fallo"),
    (rf"^{NOMBRE} makes free throw (\d) of (\d)\.$", "{0} mete el tiro libre {1} de {2}"),
    (rf"^{NOMBRE} misses free throw (\d) of (\d)\.$", "{0} falla el tiro libre {1} de {2}"),
    (rf"^{NOMBRE} makes (?:a )?free throw\.$", "{0} mete un tiro libre"),
    (rf"^{NOMBRE} misses (?:a )?free throw\.$", "{0} falla un tiro libre"),
    (rf"^Rebound by {NOMBRE}\.$", "Rebote de {0}"),
    (rf"^Defensive rebound by {NOMBRE}\.$", "Rebote defensivo de {0}"),
    (rf"^Offensive rebound by {NOMBRE}\.$", "Rebote ofensivo de {0}"),
    (rf"^{NOMBRE} wins the tip-off\.$", "{0} gana el salto inicial"),
    (r"^Official timeout\.$", "Tiempo oficial"),
)
FRASES = tuple((re.compile(p), t) for p, t in FRASES)
GENERICAS = {
    "turnover": "Pérdida de balón", "personalfoul": "Falta personal", "shootingfoul": "Falta en el tiro",
    "offensivefoul": "Falta en ataque", "technicalfoul": "Falta técnica", "officialtimeout": "Tiempo oficial",
    "timeout": "Tiempo muerto", "rebound": "Rebote", "twopointmade": "Canasta de dos", "threepointmade": "Triple",
    "twopointmiss": "Tiro de dos fallado", "threepointmiss": "Triple fallado", "freethrowmade": "Tiro libre anotado",
    "freethrowmiss": "Tiro libre fallado", "opentip": "Salto inicial",
}  # fmt: skip
_desconocidas: set[str] = set()


def hitos(c: httpx.Client, desde: datetime) -> dict[tuple, dict]:
    """(fecha, visita, local) -> identificadores del partido en vivo y de sus dos equipos en la fuente."""
    salida, cursor = {}, None
    while True:
        datos = kalshi.pedir(c, "/milestones", {
            "limit": 200, "category": "Sports", "type": "basketball_game",
            "minimum_start_date": desde.strftime("%Y-%m-%dT%H:%M:%SZ"),
        } | ({"cursor": cursor} if cursor else {}))  # fmt: skip
        for h in datos.get("milestones") or []:
            for ticker in (h.get("primary_event_tickers") or []) + (h.get("related_event_tickers") or []):
                evento = kalshi.leer_evento(ticker) if ticker.startswith("KXNBAGAME-") else None
                if evento:
                    d = h.get("details") or {}
                    salida[evento] = {"id": h["id"], "local": d.get("home_team_id"), "visita": d.get("away_team_id")}
        cursor = datos.get("cursor")
        if not cursor or not datos.get("milestones"):
            return salida


def marcador(c: httpx.Client, hito: str) -> dict:
    datos = kalshi.pedir(c, f"/live_data/milestone/{hito}", {"include_player_stats": "true"})
    return (datos.get("live_data") or {}).get("details") or {}


def periodos(c: httpx.Client, hito: str) -> list[dict]:
    datos = kalshi.pedir(c, f"/live_data/milestone/{hito}/game_stats", {})
    return sorted((datos.get("pbp") or {}).get("periods") or [], key=lambda p: p.get("period_number") or 0)


def nombres(c: httpx.Client, ids: Iterable[str]) -> dict[str, str]:
    ids, salida = list(ids), {}
    for i in range(0, len(ids), 50):
        datos = kalshi.pedir(c, "/structured_targets", {"page_size": 100, "ids": ids[i : i + 50]})
        for t in datos.get("structured_targets") or []:
            d = t.get("details") or {}
            salida[t["id"]] = t.get("name") or f"{d.get('first_name', '')} {d.get('last_name', '')}".strip()
    return salida


def _persona(nombre: str) -> str:
    return re.sub(r"^([A-Z])\.(?=\S)", r"\1. ", nombre)


def en_espanol(evento: dict) -> str | None:
    """None si es una jugada que no conocemos: mejor omitirla que mostrarla en inglés."""
    texto = (evento.get("description") or "").strip()
    for patron, plantilla in FRASES:
        m = patron.match(texto)
        if m is None:
            continue
        if plantilla in ("canasta", "fallo"):
            quien, tiro, otro = _persona(m[1]), TIRO[m[2]], m[3] and _persona(m[3])
            if plantilla == "canasta":
                return f"{tiro.capitalize()} de {quien}" + (f", asiste {otro}" if otro else "")
            return f"{quien} falla {'un triple' if tiro == 'triple' else 'de dos'}" + (f", tapa {otro}" if otro else "")
        return plantilla.format(*(_persona(g) for g in m.groups()))
    generica = GENERICAS.get(evento.get("event_type") or "")
    quien = re.search(r"\b([A-Z]\.[A-Z][\w'’\-]+(?:-[A-Z]\w+)?)", texto)
    if generica:
        return f"{generica} de {_persona(quien[1])}" if quien else generica
    if texto not in _desconocidas:
        _desconocidas.add(texto)
        log.warning("jugada sin traducir (%s): %s", evento.get("event_type"), texto)
    return None


def jugadas(periodos_crudos: list[dict], ultimas: int = 60) -> list[dict]:
    """De la más nueva a la más vieja."""
    todas = [
        {"orden": e.get("sequence") or 0, "periodo": p.get("period_number") or 0, "reloj": e.get("clock") or "",
         "texto": en_espanol(e), "local": e.get("home_points") or 0, "visita": e.get("away_points") or 0,
         "equipo": e.get("attribution")}
        for p in periodos_crudos for e in p.get("events") or [] if e.get("type") == "basketball_play"
    ]  # fmt: skip
    return sorted((j for j in todas if j["texto"]), key=lambda j: -j["orden"])[:ultimas]


def quintetos(periodos_crudos: list[dict], periodo: int) -> dict[str, list[str]] | None:
    """Los cinco de cada lado ahora mismo. None hasta el primer cambio del periodo: la fuente no dice quién lo empezó."""
    rotaciones = next((p.get("rotations") for p in periodos_crudos if p.get("period_number") == periodo), None)
    if not rotaciones:
        return None
    # Vienen de la más nueva a la más vieja. El reloj no sirve para ordenar: a veces lo corrigen.
    return {"local": rotaciones[0].get("home") or [], "visita": rotaciones[0].get("away") or []}


def por_periodo(periodos_crudos: list[dict]) -> list[dict]:
    salida, antes = [], (0, 0)
    for p in periodos_crudos:
        eventos = p.get("events") or []
        if not eventos:
            continue
        fin = max(((e.get("home_points") or 0, e.get("away_points") or 0) for e in eventos), key=sum)
        salida.append({"periodo": p.get("period_number"), "local": fin[0] - antes[0], "visita": fin[1] - antes[1]})
        antes = fin
    return salida
