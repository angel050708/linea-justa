import sys
from datetime import timedelta
from types import SimpleNamespace

import pytest
from psycopg.types.json import Jsonb
from test_api import claves, cliente, pedir  # noqa: F401
from test_bd_apoyo import AHORA, HOY, base_sembrada, insertar, sembrar_precios

from motor.api import calculos
from motor.bd.conexion import conectar

MANANA = str(HOY + timedelta(days=1))
MEDICION = {
    "desde": "2026-11-01", "hasta": "2026-12-20", "partidos": 300, "mercados": 19000,
    "porMercado": [{"mercado": "pts", "muestras": 18900, "logLossModelo": 0.7, "logLossMercado": 0.66,
                    "logLossMezcla": 0.659, "peso": 0.1}],
    "estrategia": [{"evMinimo": 0.05, "apuestas": 100, "aciertos": 50, "unidades": -6, "roi": -0.06, "error": 0.02}],
}  # fmt: skip


@pytest.fixture(scope="module")
def bd():
    with base_sembrada() as url:
        with conectar(url) as con:
            sembrar_precios(con)
            insertar(con, "contra_mercado", datos=Jsonb(MEDICION))
            con.execute("update proyecciones set con_mercado = true, pmf_modelo = '{0.5,0.5}' where estadistica = 'pts'")
            con.execute("update proyecciones_partido set margen_final = 6, total_final = 224, prob_local_final = 0.7")
            con.execute("update parlays set perfil = 'por_cuota', cuota_objetivo = 3, casa = 'kalshi' where nombre = 'Seguro'")
        yield url


def jugadas(respuesta):
    return [(x["mercado"], x["lado"]) for x in respuesta["lineas"]]


def test_cuotas_forma_y_orden(cliente):  # noqa: F811
    r = pedir(cliente, "/v1/cuotas")
    claves(r, "fecha actualizada casas total lineas bloqueadas")
    assert r["fecha"] == MANANA and r["total"] == 3 and r["actualizada"] == AHORA.strftime("%Y-%m-%dT%H:%M:%SZ")
    assert jugadas(r) == [("pts", "mas"), ("reb", "menos"), ("ganador", "local")]
    linea = r["lineas"][0]
    claves(
        linea,
        "partidoId inicio enfrentamiento jugador equipoId mercado lado linea precios probModelo"
        " probMercado probFinal cuotaMinima ev fraccionBanca movimiento",
    )
    claves(linea["precios"][0], "casa cuota apertura disponible actualizada")
    assert [p["casa"] for p in linea["precios"]] == ["draftkings", "kalshi", "bet_uno"]
    assert r["lineas"][2]["jugador"] is None and r["lineas"][2]["linea"] is None
    casas = {c["id"]: (c["nombre"], c["tipo"], c["lineas"]) for c in r["casas"]}
    assert casas == {"kalshi": ("Kalshi", "bolsa", 2), "draftkings": ("DraftKings", "casa", 1),
                     "bet_uno": ("Bet Uno", "casa", 1), "a": ("A", "casa", 1)}  # fmt: skip
    assert jugadas(pedir(cliente, "/v1/cuotas?orden=probabilidad")) == [
        ("ganador", "local"),
        ("reb", "menos"),
        ("pts", "mas"),
    ]
    assert jugadas(pedir(cliente, "/v1/cuotas?orden=cuota")) == [("pts", "mas"), ("reb", "menos"), ("ganador", "local")]


@pytest.mark.parametrize(
    ("consulta", "mercados"),
    [
        ("partidoId=100", ["pts", "reb", "ganador"]),
        ("partidoId=99", []),
        ("jugadorId=20", ["reb"]),
        ("mercado=ganador", ["ganador"]),
        ("casa=kalshi", ["pts", "reb"]),
        ("casa=no-existe", []),
        ("cuotaMin=2.05", ["pts"]),
        ("cuotaMax=1.4", ["ganador"]),
        ("casa=kalshi&cuotaMin=1.9", ["pts"]),
        ("casa=kalshi&cuotaMax=1.7", ["reb"]),
        ("casa=kalshi&cuotaMin=2", []),
        ("evMin=0.1", ["pts"]),
        ("evMin=0&mercado=reb", ["reb"]),
        (f"fecha={HOY - timedelta(days=2)}", []),
    ],
)
def test_filtros(cliente, consulta, mercados):  # noqa: F811
    r = pedir(cliente, f"/v1/cuotas?{consulta}")
    assert [x["mercado"] for x in r["lineas"]] == mercados and r["total"] == len(mercados)


def test_paginas(cliente):  # noqa: F811
    r = pedir(cliente, "/v1/cuotas?limite=1&desde=1")
    assert r["total"] == 3 and jugadas(r) == [("reb", "menos")]
    lejos = pedir(cliente, "/v1/cuotas?desde=50")
    assert lejos["total"] == 3 and lejos["lineas"] == []


@pytest.mark.parametrize(
    "consulta",
    ["limite=0", "limite=201", "desde=-1", "orden=nada", "mercado=goles", "cuotaMin=0.5", "cuotaMin=nan",
     "evMin=-2", "jugadorId=0", "otra=1", "casa=" + "a" * 41, "fecha=hoy"],
)  # fmt: skip
def test_filtros_invalidos(cliente, consulta):  # noqa: F811
    pedir(cliente, f"/v1/cuotas?{consulta}", 422)


def test_columnas_nuevas(cliente):  # noqa: F811
    partido = pedir(cliente, "/v1/partidos/100")
    assert partido["proyeccion"]["final"] == {"margen": 6, "total": 224, "probLocal": pytest.approx(0.7)}
    assert partido["proyecciones"][0]["conMercado"] is True and partido["proyecciones"][0]["mediaModelo"] == 0.5
    # La línea principal de la escalera, no la primera ni la más alta.
    assert partido["mercado"]["handicapLocal"] == -6.5 and partido["mercado"]["total"] == 224.5
    (parlay,) = pedir(cliente, f"/v1/parlays?fecha={MANANA}")["parlays"]
    assert (parlay["perfil"], parlay["cuotaObjetivo"], parlay["casa"]) == ("por_cuota", 3, "kalshi")
    medicion = pedir(cliente, "/v1/rendimiento")["contraMercado"]
    assert medicion == MEDICION


def test_medicion_mal_formada(cliente, bd):  # noqa: F811
    with conectar(bd) as con:
        con.execute("update contra_mercado set datos = '[1]'")
    assert pedir(cliente, "/v1/rendimiento")["contraMercado"] is None


class EvaluadorFalso:
    def __init__(self, con, partido_ids):
        assert partido_ids == [100]

    def evaluar(self, partido_id, jugador_id, mercado, lado, linea, cuota):
        if mercado == "ast":
            return None
        if mercado == "blk":
            raise ValueError("imposible")
        return {"prob_modelo": 0.6, "prob_mercado": None, "prob_final": 0.6, "cuota_minima": 1.75,
                "ev": 0.6 * cuota - 1, "fraccion_banca": 0.02, "sobra": 1}  # fmt: skip


def test_evaluar_texto_pegado(cliente, monkeypatch, caplog):  # noqa: F811
    monkeypatch.setitem(sys.modules, "motor.mercado.evaluar", SimpleNamespace(Evaluador=EvaluadorFalso))
    texto = (
        "Tatum más de 26.5 puntos 2.00\nCeltics ML 1.45\nTatum más de 4.5 asistencias 1.8\n"
        "Tatum más de 0.5 tapones 1.8\nLeBron James más de 20.5 puntos 1.9"
    )
    r = pedir(cliente, "/v1/lineas/evaluar", json={"fecha": None, "texto": texto})
    claves(r, "lineas noReconocidas")
    jugador, equipo = r["lineas"]
    claves(
        jugador,
        "texto partidoId enfrentamiento jugador equipoId mercado lado linea cuota probModelo"
        " probMercado probFinal cuotaMinima ev fraccionBanca",
    )
    assert jugador["jugador"]["id"] == 10 and jugador["enfrentamiento"] == "LAC @ BOS"
    assert jugador["ev"] == pytest.approx(0.2)
    assert equipo["jugador"] is None and equipo["equipoId"] == 1 and equipo["mercado"] == "ganador"
    motivos = " ".join(x["motivo"] for x in r["noReconocidas"])
    assert "No reconozco" in motivos and "No hay proyección" in motivos and "no son posibles" in motivos
    assert "LeBron" not in caplog.text


def test_sin_partidos_ese_dia_no_reconoce_nada(cliente):  # noqa: F811
    r = pedir(cliente, "/v1/lineas/evaluar", json={"fecha": "2001-01-01", "texto": "Tatum más de 26.5 puntos 2"})
    assert r["lineas"] == [] and r["noReconocidas"]


@pytest.mark.parametrize(
    "cuerpo",
    [
        {"texto": "x"},
        {"fecha": None, "texto": ""},
        {"fecha": None, "texto": "a" * 8001},
        {"fecha": None, "texto": "a\n" * 121},
        {"fecha": None, "texto": "x", "extra": 1},
        {"fecha": None, "texto": 5},
    ],
)
def test_texto_invalido(cliente, cuerpo):  # noqa: F811
    pedir(cliente, "/v1/lineas/evaluar", 422, json=cuerpo)


CANDIDATA = {"partidoId": 100, "jugadorId": 10, "mercado": "pts", "lado": "mas", "linea": 26.5, "cuota": 1.9}
PETICION = {"fecha": None, "cuotaObjetivo": 3, "patasMax": 3, "casa": None, "candidatas": None}


def test_sugerir(cliente, monkeypatch):  # noqa: F811
    pata = {"partido_id": 100, "jugador_id": 10, "mercado": "pts", "lado": "mas", "linea": 26.5, "cuota": 1.9,
            "jugador": {"id": 10, "nombre": "Jayson Tatum", "posicion": "F", "equipo_id": 1, "dorsal": "0"}, "equipo_id": 1,
            "enfrentamiento": "LAC @ BOS", "inicio": AHORA, "prob": 0.6}  # fmt: skip
    opcion = {"patas": [pata], "cuota": 3.1, "prob_conjunta": 0.35, "prob_independiente": 0.34,
              "cuota_minima": 3.0, "ev": 0.08, "fraccion_banca": 0.01, "casa": None}  # fmt: skip
    pedidas = []

    def sugerir(con, fecha, cuota_objetivo, patas_max, casa, candidatas):
        pedidas.append((str(fecha), cuota_objetivo, patas_max, casa, candidatas))
        return {"cuota_objetivo": cuota_objetivo, "opciones": [opcion], "mensaje": None}

    monkeypatch.setitem(sys.modules, "motor.picks.sugerir", SimpleNamespace(sugerir=sugerir))
    r = pedir(cliente, "/v1/parlay/sugerir", json=PETICION)
    claves(r, "cuotaObjetivo opciones mensaje")
    claves(r["opciones"][0], "patas cuota probConjunta probIndependiente cuotaMinima ev fraccionBanca casa")
    claves(
        r["opciones"][0]["patas"][0],
        "partidoId jugadorId mercado lado linea cuota jugador equipoId enfrentamiento inicio prob",
    )
    assert pedidas == [(MANANA, 3, 3, None, None)]
    pedir(cliente, "/v1/parlay/sugerir", json={**PETICION, "candidatas": [CANDIDATA]})
    assert pedidas[1][4][0]["jugador_id"] == 10
    with calculos._turno_sugerencia:
        pedir(cliente, "/v1/parlay/sugerir", 503, json=PETICION)


@pytest.mark.parametrize(
    "cambio",
    [
        {"cuotaObjetivo": 1.4},
        {"cuotaObjetivo": 51},
        {"patasMax": 1},
        {"patasMax": 9},
        {"candidatas": [CANDIDATA] * 121},
        {"candidatas": [{**CANDIDATA, "cuota": 1}]},
        {"candidatas": [{**CANDIDATA, "lado": "local"}]},
        {"casa": "a" * 41},
        {"extra": 1},
    ],
)
def test_sugerir_invalido(cliente, cambio):  # noqa: F811
    pedir(cliente, "/v1/parlay/sugerir", 422, json={**PETICION, **cambio})
