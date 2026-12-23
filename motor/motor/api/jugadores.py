"""Búsqueda y ficha de jugador."""

from collections import defaultdict

from motor.api import comun
from motor.api import esquemas as e
from motor.api.errores import NoEncontrado
from motor.mercado.nombres import normalizar

_PROMEDIADAS = ("min", "pts", "reb", "ast", "fg3", "stl", "blk", "tov")


def buscar(con, texto: str) -> list[e.JugadorBreve]:
    # normalizar solo deja letras, números y espacios: no quedan comodines de LIKE.
    clave = normalizar(texto)
    if not clave:
        return []
    filas = con.execute(
        "select id, nombre, posicion, equipo_id, dorsal from jugadores where nombre_busqueda like %s"
        " order by nombre_busqueda not like %s, nombre, id limit 20",
        (f"%{clave}%", f"{clave}%"),
    )
    return [e.JugadorBreve(**f) for f in filas]


def promedios(partidos: list[dict]) -> e.PromediosJugador:
    juegos = len(partidos)

    def media(valores: list) -> float:
        return sum(valores) / len(valores) if valores else 0.0

    tiros = 2 * sum(p["fga"] + 0.44 * p["fta"] for p in partidos)
    return e.PromediosJugador(
        juegos=juegos,
        **{c: media([p[c] for p in partidos]) for c in _PROMEDIADAS},
        uso_pct=media([p["uso"] for p in partidos if p["uso"] is not None]),
        ts_pct=sum(p["pts"] for p in partidos) / tiros if tiros else 0.0,
    )


def detalle(con, jugador_id: int) -> e.JugadorDetalle:
    jugador = con.execute(
        "select j.id, j.nombre, j.posicion, j.equipo_id, j.dorsal, l.estado, l.motivo"
        " from jugadores j left join lesiones l on l.jugador_id = j.id where j.id = %s",
        (jugador_id,),
    ).fetchone()
    if jugador is None:
        raise NoEncontrado()
    actual = con.execute("select max(temporada) as t from jugador_partidos").fetchone()["t"]
    historia = con.execute(
        "select * from jugador_partidos where jugador_id = %s and min > 0 order by fecha desc, partido_id desc",
        (jugador_id,),
    ).fetchall()
    temporada = [p for p in historia if p["temporada"] == actual]
    rivales = defaultdict(list)
    for partido in historia:
        rivales[partido["rival_id"]].append(partido)
    return e.JugadorDetalle(
        jugador=e.JugadorBreve(**jugador),
        equipo=comun.equipos_por_id(con)[jugador["equipo_id"]],
        estado=jugador["estado"] or "disponible",
        motivo=jugador["motivo"],
        temporada=promedios(temporada),
        ultimos10=promedios(historia[:10]),
        casa=promedios([p for p in temporada if p["es_local"]]),
        fuera=promedios([p for p in temporada if not p["es_local"]]),
        partidos=[e.PartidoJugador(**p) for p in temporada],
        rivales=[e.ContraRival(equipo_id=r, juegos=len(ps), promedios=promedios(ps)) for r, ps in sorted(rivales.items())],
        proximas=comun.proyecciones(
            con,
            "pr.jugador_id = %s and p.estado = 'programado' and p.fecha >= %s",
            (jugador_id, comun.hoy_este()),
        ),
    )
