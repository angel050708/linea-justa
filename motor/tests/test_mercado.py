import logging
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from test_bd_apoyo import AHORA, base_sembrada

from motor.bd.conexion import conectar
from motor.mercado import margen
from motor.mercado.nombres import buscar_jugador, clave_jugador, es_equipo
from motor.mercado.presupuesto import disponibles_hoy
from motor.mercado.the_odds_api import capturar


def test_americana_a_decimal():
    assert margen.americana_a_decimal(150) == 2.5
    assert margen.americana_a_decimal(-200) == 1.5
    with pytest.raises(ValueError):
        margen.americana_a_decimal(50)


def test_sin_margen():
    assert margen.sin_margen(1.91, 1.91) == pytest.approx(0.5)
    a, b = margen.sin_margen(1.2, 4.5), margen.sin_margen(4.5, 1.2)
    assert a + b == pytest.approx(1)
    # El método de potencia le quita más al improbable que el proporcional.
    assert b < (1 / 4.5) / (1 / 4.5 + 1 / 1.2)
    assert 0 < margen.sin_margen(1.0000001, 1.5) <= 1
    with pytest.raises(ValueError):
        margen.sin_margen(1, 2)


def test_consenso_usa_la_mediana_de_casas_completas():
    pares = [(1.9, 1.9), (1.8, 2.0), (2.0, 1.8), (1.5, None)]
    assert margen.consenso(pares) == pytest.approx(0.5)
    assert margen.consenso(pares[:2]) is None
    assert margen.consenso([], minimo=0) is None


def test_mezclar_y_apostar():
    assert margen.mezclar(0.6, None, 0.5) == 0.6
    assert margen.mezclar(0.6, 0.4, 0.5) == pytest.approx(0.5)
    assert margen.mezclar(0.6, 0.4, 1) == pytest.approx(0.6)
    assert margen.ev(0.55, 2.0) == pytest.approx(0.1)
    assert margen.kelly(0.52, 2.0) == pytest.approx(0.01)
    assert margen.kelly(0.9, 2.0) == 0.02
    assert margen.kelly(0.4, 2.0) == 0
    assert margen.cuota_minima(0.5) == pytest.approx(2.06)


def test_nombres():
    assert clave_jugador("Nikola Jokić") == "nikola jokic"
    assert clave_jugador("P.J. Washington Jr.") == "pj washington"
    assert clave_jugador("Robert Williams III") == "robert williams"
    assert clave_jugador("Shai Gilgeous-Alexander") == "shai gilgeous alexander"
    assert es_equipo("Los Angeles Clippers", "Clippers") and es_equipo("Portland Trail Blazers", "Blazers")
    assert not es_equipo("Boston Celtics", "Clippers")
    plantel = [
        {"id": 1, "nombre": "Gary Trent Jr."},
        {"id": 2, "nombre": "Gary Trent"},
        {"id": 3, "nombre": "Day'Ron Sharpe"},
    ]
    assert buscar_jugador("Gary Trent", plantel) is None
    assert buscar_jugador("DayRon Sharpe", plantel) == 3
    assert buscar_jugador("Nadie", plantel) is None


def test_presupuesto():
    dia = datetime(2026, 12, 22, tzinfo=UTC)  # quedan 10 días
    assert disponibles_hoy(500, 100, 0, None, dia, 4) == 40
    assert disponibles_hoy(500, 100, 16, None, dia, 4) == 25
    assert disponibles_hoy(500, 100, 40, None, dia, 4) == 4
    assert disponibles_hoy(500, 100, 60, None, dia, 4) == 0
    assert disponibles_hoy(500, 0, 0, 30, dia, 4) == 4  # manda lo que dice el proveedor
    assert disponibles_hoy(500, 498, 0, None, dia, 4) == 0
    assert disponibles_hoy(20, 0, 0, None, dia, 4) == 4


@pytest.fixture
def con():
    with base_sembrada() as url, conectar(url) as conexion:
        yield conexion


def proveedor(pedidos: list, estado_cuotas: int = 200):
    def responder(pedido: httpx.Request) -> httpx.Response:
        pedidos.append(pedido.url.path)
        if pedido.url.path.endswith("/events"):
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "ev1",
                        "commence_time": (AHORA + timedelta(days=1)).isoformat(),
                        "home_team": "Boston Celtics",
                        "away_team": "Los Angeles Clippers",
                    }
                ],
            )
        salidas = [
            {"name": lado, "description": nombre, "point": 26.5, "price": 1.9}
            for nombre in ("Jayson Tatum", "Derrick Jones", "Desconocido")
            for lado in ("Over", "Under")
        ]
        mercado = {"key": "player_points", "outcomes": salidas}
        cuerpo = {"bookmakers": [{"key": "casa1", "markets": [mercado]}]}
        cabeceras = {"x-requests-remaining": "496", "x-requests-last": "1"}
        return httpx.Response(estado_cuotas, json=cuerpo, headers=cabeceras)

    return httpx.Client(transport=httpx.MockTransport(responder))


def test_sin_clave_no_hace_nada(monkeypatch):
    monkeypatch.delenv("ODDS_API_KEY", raising=False)
    assert capturar(None, [100]) == 0


def test_capturar_guarda_y_anota_el_uso(con, monkeypatch, caplog):
    monkeypatch.setenv("ODDS_API_KEY", "clave-secreta")
    caplog.set_level(logging.DEBUG)
    pedidos = []
    assert capturar(con, [{"id": 100}, {"id": 99}], cliente=proveedor(pedidos), ahora=AHORA) == 4
    assert len(pedidos) == 2
    jugadores = con.execute("select distinct jugador_id from cuotas where mercado = 'pts'").fetchall()
    assert {f["jugador_id"] for f in jugadores} == {10, 20}
    uso = con.execute("select creditos, restantes from uso_api").fetchone()
    assert uso == {"creditos": 1, "restantes": 496}
    assert "1 nombres sin emparejar" in caplog.text
    assert "clave-secreta" not in caplog.text


def test_un_error_del_proveedor_no_rompe(con, monkeypatch, caplog):
    monkeypatch.setenv("ODDS_API_KEY", "clave-secreta")
    caplog.set_level(logging.DEBUG)
    assert capturar(con, [100], cliente=proveedor([], estado_cuotas=429), ahora=AHORA) == 0
    assert "429" in caplog.text and "clave-secreta" not in caplog.text


def test_sin_presupuesto_no_pide(con, monkeypatch):
    monkeypatch.setenv("ODDS_API_KEY", "x")
    monkeypatch.setenv("ODDS_API_CREDITOS_MES", "3")
    pedidos = []
    assert capturar(con, [100], cliente=proveedor(pedidos), ahora=AHORA) == 0
    assert pedidos == []
