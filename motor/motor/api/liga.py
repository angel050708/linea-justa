"""Tablas de toda la liga: defensa por posición y líderes."""

from psycopg import sql

from motor.api import comun
from motor.api import esquemas as e

_COMPONENTES = {
    "pra": ("pts", "reb", "ast"),
    "pr": ("pts", "reb"),
    "pa": ("pts", "ast"),
    "ra": ("reb", "ast"),
}


def defensa(con, ventana: str) -> e.TablaDefensa:
    filas = con.execute(
        "select equipo_id, posicion, estadistica, concede, indice, puesto from defensa_posicion"
        " where ventana = %s order by posicion, estadistica, puesto, equipo_id",
        (ventana,),
    ).fetchall()
    return e.TablaDefensa(
        ventana=ventana,
        equipos=list(comun.equipos_por_id(con).values()),
        filas=[e.DefensaPosicion(**f) for f in filas],
    )


def lideres(con, estadistica: e.Estadistica, limite: int = 30) -> e.Lideres:
    """Por promedio de la temporada, entre quienes jugaron al menos un 20 % del máximo de partidos."""
    columnas = _COMPONENTES.get(estadistica, (estadistica,))
    suma = sql.SQL(" + ").join(sql.Identifier("jp", c) for c in columnas)
    consulta = sql.SQL(
        "with t as ("  # noqa: S608
        " select jp.jugador_id, count(*)::int as juegos, avg({suma})::float8 as valor,"
        "  (sum({suma}) * 36 / sum(jp.min))::float8 as por_minuto36"
        " from jugador_partidos jp where jp.min > 0"
        "  and jp.temporada = (select max(temporada) from jugador_partidos)"
        " group by jp.jugador_id)"
        " select t.juegos, t.valor, t.por_minuto36, " + comun.COLUMNAS_JUGADOR + " from t join jugadores j on j.id = t.jugador_id"
        " where t.juegos >= (select ceil(max(juegos) * 0.2) from t)"
        " order by t.valor desc, t.juegos desc, j.id limit %s"
    ).format(suma=suma)
    filas = con.execute(consulta, (limite,))
    return e.Lideres(
        estadistica=estadistica,
        filas=[e.Lider(**f, jugador=comun.jugador_breve(f)) for f in filas],
    )
