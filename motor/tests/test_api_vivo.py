import json

import pytest
from fastapi.testclient import TestClient
from test_bd_apoyo import abrir_sesion, base_sembrada, insertar, url_api, url_cuentas

from motor.api.app import crear_app
from motor.bd.conexion import conectar

CLAVE = "clave-de-pruebas"
TRAMO = {"desde": 4, "hasta": 6, "jugadas": 100, "salieron": 18, "roi": -0.12}


@pytest.fixture
def cliente():
    with base_sembrada() as url:
        with conectar(url) as con:
            con.execute("update partidos set inicio = now() - interval '1 hour' where id = 100")
            insertar(con, "vivo_partidos", partido_id=100, hito="h", estado="en_vivo", periodo=2, reloj="6:00",
                     puntos_local=51, puntos_visita=48, posesion="local", prob_local=0.7,
                     por_periodo=json.dumps([{"periodo": 1, "local": 30, "visita": 25}]),
                     jugadas=json.dumps([{"orden": n, "periodo": 2, "reloj": "6:00", "texto": str(n), "local": 51,
                                          "visita": 48, "equipoId": 1} for n in (1, 2)]))
            for jugador, equipo, pts in ((10, 1, 20), (11, 1, 8), (20, 2, 12)):
                insertar(con, "vivo_jugadores", partido_id=100, jugador_id=jugador, equipo_id=equipo, titular=True,
                         en_cancha=True, min=18, pts=pts, reb=3, ast=2, fg3=1, stl=0, blk=0, tov=1, faltas=2,
                         tiros_metidos=5, tiros_intentados=9)
            con.execute("insert into contra_mercado (datos) values (%s)"
                        " on conflict (id) do update set datos = excluded.datos", (json.dumps({"tramos": [TRAMO]}),))
        with pytest.MonkeyPatch.context() as parche:
            parche.setenv("DATABASE_URL", url_api(url))
            parche.setenv("DATABASE_CUENTAS_URL", url_cuentas(url))
            parche.setenv("CLAVE_INTERNA", CLAVE)
            app = crear_app()
        with TestClient(app, headers={"X-Clave-Interna": CLAVE, **abrir_sesion(url, "angel", rol="dueno")}) as cliente:
            yield cliente


def test_en_vivo(cliente):
    dia = cliente.get("/v1/vivo").json()
    (partido,) = dia["partidos"]
    assert partido["estado"] == "en_vivo" and partido["marcador"] == {"local": 51, "visita": 48}
    assert [j["jugador"]["id"] for j in partido["destacados"]] == [10, 20, 11]
    detalle = cliente.get("/v1/vivo/100").json()
    assert [j["orden"] for j in detalle["jugadas"]] == [2, 1] and len(detalle["jugadores"]) == 3
    assert detalle["porPeriodo"] == [{"periodo": 1, "local": 30, "visita": 25}]
    assert cliente.get("/v1/vivo/99").json()["estado"] == "final"
    assert cliente.get("/v1/vivo/12345").status_code == 404


def test_lo_empezado_no_parece_por_jugar(cliente):
    partido = cliente.get("/v1/partidos/100").json()
    assert partido["estado"] == "en_juego" and partido["marcador"] == {"local": 51, "visita": 48}
    assert cliente.get("/v1/picks").json()["tramos"] == [TRAMO]
