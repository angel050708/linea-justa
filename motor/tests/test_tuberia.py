"""Publicación y liquidación contra PostgreSQL: es lo que sostiene el historial."""

import copy
from datetime import timedelta

import polars as pl
import pytest
from test_bd_apoyo import AHORA, HOY, base_migrada, insertar

from motor.bd.conexion import conectar
from motor.picks.liquidar import liquidar
from motor.tuberia import tablas

PARTIDO = 100


@pytest.fixture
def con():
    with base_migrada() as url, conectar(url) as c:
        for i in (1, 2):
            insertar(c, "equipos", id=i, abrev=f"E{i}", nombre="x", ciudad="x", color="#000", color_alt="#fff")
        for i in (10, 11, 12):
            insertar(c, "jugadores", id=i, nombre=f"J{i}", posicion="G", equipo_id=1, nombre_busqueda=f"j{i}")
        insertar(
            c,
            "partidos",
            id=PARTIDO,
            temporada=2027,
            fecha=HOY,
            inicio=AHORA + timedelta(hours=3),
            local_id=1,
            visita_id=2,
            estado="programado",
        )
        for _ in range(3):
            c.execute("insert into corridas (tipo) values ('diaria')")
        yield c


def _pick(jugador=10, linea=20.5, **extra):
    return {
        "partido_id": PARTIDO,
        "fecha": HOY,
        "jugador_id": jugador,
        "equipo_id": 1,
        "mercado": "pts",
        "lado": "mas",
        "linea": linea,
        "tipo": "referencia",
        "prob_modelo": 0.6,
        "prob_mercado": None,
        "prob_final": 0.6,
        "cuota": None,
        "casa": None,
        "cuota_justa": 1.67,
        "cuota_minima": 1.72,
        "ev": None,
        "fraccion_banca": None,
        "confianza": 2,
        "razones": ["x"],
        **extra,
    }


def _parlay(*patas):
    return [
        {
            "fecha": HOY, "perfil": "por_cuota", "nombre": "x", "prob_conjunta": 0.36, "prob_independiente": 0.36,
            "cuota_justa": 2.8, "cuota_minima": 2.9, "cuota": 3.0, "ev": 0.0, "cuota_objetivo": 3, "casa": "a",
            "patas": list(patas),
        }
    ]  # fmt: skip


def _publicar(con, corrida, *picks, parlay=True):
    picks = copy.deepcopy(list(picks))
    tablas.picks(con, corrida, [PARTIDO], picks)
    tablas.parlays(con, corrida, [HOY], _parlay(*copy.deepcopy(picks)) if parlay else [])


def _terminar(con, **puntos):
    con.execute("update partidos set estado = 'final', marcador_local = 110, marcador_visita = 100, inicio = now()")
    for jugador, pts in puntos.items():
        insertar(
            con,
            "jugador_partidos",
            jugador_id=int(jugador[1:]),
            partido_id=PARTIDO,
            temporada=2027,
            fecha=HOY,
            equipo_id=1,
            rival_id=2,
            es_local=True,
            titular=True,
            min=30,
            pts=pts,
            reb=1,
            ast=1,
            fg3=1,
            stl=0,
            blk=0,
            tov=0,
            fga=10,
            fta=2,
        )


def _resultados(con):
    return {f["jugador_id"]: f["resultado"] for f in con.execute("select jugador_id, resultado from picks")}


def test_el_dorsal_sale_de_la_plantilla_y_se_quita_al_salir_de_ella(con):
    nombres = ["Uno", "Dos", "Tres"]
    historico = pl.DataFrame({"jugador_id": [10, 11, 12], "nombre": nombres, "posicion": ["G"] * 3, "equipo_id": [1] * 3, "fecha": [HOY] * 3})
    plantilla = pl.DataFrame({"athlete_id": [10, 11, 12], "display_name": nombres, "team_id": [2, 1, 1],
                              "position_abbreviation": ["PG"] * 3, "jersey": ["00", None, "?"]})  # fmt: skip

    def dorsales():
        return [f["dorsal"] for f in con.execute("select dorsal from jugadores order by id")]

    tablas.jugadores(con, plantilla, historico)
    assert dorsales() == ["00", None, None]
    tablas.jugadores(con, plantilla.filter(pl.col("athlete_id") != 10), historico)
    assert dorsales() == [None, None, None]


def test_republicar_no_duplica_ni_borra(con):
    _publicar(con, 1, _pick(10), _pick(11))
    _publicar(con, 2, _pick(10, tipo="valor", cuota=1.95, casa="a", ev=0.1))
    filas = con.execute("select jugador_id, tipo, vigente from picks order by jugador_id").fetchall()
    assert [(f["jugador_id"], f["tipo"], f["vigente"]) for f in filas] == [
        (10, "valor", True),
        (11, "referencia", False),
    ]
    assert [f["vigente"] for f in con.execute("select vigente from parlays order by id")] == [False, True]


def test_liquida_tambien_lo_que_dejo_de_recomendarse(con):
    _publicar(con, 1, _pick(10), _pick(11), _pick(12), parlay=False)
    _publicar(con, 2, _pick(10), parlay=False)
    _terminar(con, j10=25, j11=20)
    assert liquidar(con) == 3
    assert _resultados(con) == {10: "gana", 11: "pierde", 12: "nula"}
    assert liquidar(con) == 0


def test_no_liquida_hasta_tener_estadisticas(con):
    _publicar(con, 1, _pick(10))
    _terminar(con)
    assert liquidar(con) == 0 and _resultados(con) == {10: "pendiente"}


@pytest.mark.parametrize(
    ("puntos", "fin"),
    [
        ({"j10": 25, "j11": 25}, "gana"),
        ({"j10": 25, "j11": 5}, "pierde"),
        ({"j10": 25}, "gana"),
        ({"j12": 1}, "nula"),
    ],
)
def test_parlay_ignora_patas_nulas(con, puntos, fin):
    _publicar(con, 1, _pick(10), _pick(11))
    _terminar(con, **puntos)
    liquidar(con)
    assert con.execute("select resultado from parlays").fetchone()["resultado"] == fin


def test_el_cierre_es_posterior_al_pick_y_de_la_misma_casa(con):
    _publicar(con, 1, _pick(10, tipo="valor", cuota=2.0, casa="a", ev=0.1), parlay=False)
    con.execute("update picks set precio_en = now() - interval '2 hours'")
    for casa, cuota, horas in (("a", 1.8, 1), ("b", 1.5, 0.5)):
        insertar(
            con,
            "cuotas_vigentes",
            partido_id=PARTIDO,
            jugador_id=10,
            mercado="pts",
            linea=20.5,
            lado="mas",
            casa=casa,
            cuota=cuota,
            apertura=cuota,
            vista=AHORA - timedelta(hours=horas),
        )
    _terminar(con, j10=30)
    liquidar(con)
    fila = con.execute("select cuota_cierre, clv from picks").fetchone()
    assert fila["cuota_cierre"] == pytest.approx(1.8) and fila["clv"] == pytest.approx(2 / 1.8 - 1, abs=1e-6)


def test_un_valor_publicado_no_pierde_su_precio(con):
    _publicar(con, 1, _pick(10, tipo="valor", cuota=1.95, casa="a", ev=0.1), parlay=False)
    _publicar(con, 2, _pick(10), parlay=False)
    fila = con.execute("select tipo, cuota, casa, vigente from picks").fetchone()
    assert (fila["tipo"], round(fila["cuota"], 2), fila["casa"], fila["vigente"]) == ("valor", 1.95, "a", True)


def test_un_parlay_en_juego_sigue_visible(con):
    _publicar(con, 1, _pick(10), _pick(11))
    con.execute("update partidos set inicio = now() - interval '1 hour'")
    tablas.parlays(con, 2, [HOY], [])
    assert con.execute("select vigente from parlays").fetchone()["vigente"]


def test_las_patas_de_un_parlay_no_son_picks_recomendados(con):
    tablas.parlays(con, 1, [HOY], _parlay(_pick(10), _pick(11)))
    filas = con.execute("select vigente, solo_parlay, cuota_publicada from picks").fetchall()
    assert filas == [{"vigente": False, "solo_parlay": True, "cuota_publicada": None}] * 2
    _publicar(con, 2, _pick(10), parlay=False)
    assert con.execute("select solo_parlay, vigente from picks where jugador_id = 10").fetchone() == {
        "solo_parlay": False, "vigente": True}  # fmt: skip


def test_con_la_fuente_caida_no_se_anula_nada(con):
    _publicar(con, 1, _pick(10), parlay=False)
    con.execute("update partidos set inicio = now() - interval '5 days', fecha = fecha - 5")
    liquidar(con)
    assert _resultados(con) == {10: "pendiente"}
    insertar(con, "partidos", id=101, temporada=2027, fecha=HOY, inicio=AHORA, local_id=1, visita_id=2, estado="final")
    liquidar(con)
    assert _resultados(con) == {10: "nula"}


def test_la_pata_guarda_su_cuota_aunque_el_pick_suelto_no_tenga(con):
    _publicar(con, 1, _pick(10), parlay=False)
    tablas.parlays(con, 1, [HOY], _parlay(_pick(10, cuota=1.6), _pick(11, cuota=1.9)))
    filas = con.execute("select a.cuota, k.cuota as suelta from parlay_patas a join picks k on k.id = a.pick_id order by orden")
    assert [(round(f["cuota"], 2), f["suelta"]) for f in filas] == [(1.6, None), (1.9, pytest.approx(1.9))]
