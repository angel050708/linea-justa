from datetime import UTC, date, datetime

import pytest

from motor.config import ESTE
from motor.picks import seleccion as s
from motor.picks.liquidar import resultado
from motor.tuberia.programador import HORAS, proxima_corrida, proxima_tarea, toca_entrenar


def _linea(jugador=1, **extra):
    return {
        "partido_id": 1, "jugador_id": jugador, "equipo_id": 10, "fecha": date(2026, 12, 23), "mercado": "pts", "lado": "mas",
        "linea": 19.5, "prob_modelo": 0.55, "prob_mercado": 0.5, "prob_final": 0.505, "mejor_cuota": 2.10,
        "mejor_casa": "polymarket", "cuota_minima": 2.04, "ev": 0.06, "fraccion_banca": 0.01, "movimiento": 0.0,
        "disponible": 100.0, "casas": 2, **extra,
    }  # fmt: skip


def _props(*jugadores, estado="disponible"):
    return {
        (1, j, "pts"): {"estado_jugador": estado, "promedio_temporada": 21.0, "promedio_10": 22.0, "factores": []}
        for j in jugadores
    }


def test_valor_es_que_una_casa_pague_mas_que_el_precio_justo():
    (p,) = s.elegir([_linea()], _props(1))
    assert (p["tipo"], p["casa"], p["cuota"]) == ("valor", "polymarket", 2.10)
    assert p["razones"][0] == "Polymarket paga 2.10; el precio justo es 1.98"


@pytest.mark.parametrize("cambio", [
    {"ev": 0.01}, {"ev": 0.6}, {"disponible": 5.0}, {"prob_final": 0.03},
])  # fmt: skip
def test_no_es_valor(cambio):
    assert s.de_valor([_linea(**cambio)], _props(1)) == []


@pytest.mark.parametrize("estado", ["dudoso", "improbable", "fuera"])
def test_un_jugador_en_duda_no_se_recomienda(estado):
    assert s.elegir([_linea()], _props(1, estado=estado)) == []


def test_un_solo_pick_por_jugador_y_gana_el_de_mas_valor():
    picks = s.elegir([_linea(ev=0.03, linea=24.5), _linea(ev=0.08)], _props(1))
    assert [p["linea"] for p in picks] == [19.5]


def test_ganador_y_handicap_son_la_misma_idea():
    lineas = [_linea(None, mercado=m, lado="local", linea=x) for m, x in (("ganador", None), ("handicap", -2.5))]
    assert len(s.de_valor(lineas, {})) == 1


def test_la_referencia_no_presume_cuota_y_pide_que_el_modelo_vea_mas():
    (p,) = s.de_referencia([_linea(ev=-0.02)], _props(1), set())
    assert p["tipo"] == "referencia" and p["cuota"] is None and p["cuota_minima"] == 2.04
    assert "todavía no alcanza" in p["razones"][0]
    assert s.de_referencia([_linea(ev=-0.02, prob_modelo=0.51)], _props(1), set()) == []


def test_no_llena_todo_con_un_partido():
    lineas = [_linea(j, ev=-0.02) for j in range(1, 8)]
    assert len(s.de_referencia(lineas, _props(*range(1, 8)), set())) == s.MAX_POR_PARTIDO


@pytest.mark.parametrize(("lado", "linea", "valor", "fin"), [
    ("mas", 24.5, 25, "gana"), ("mas", 25, 25, "nula"), ("menos", 24.5, 25, "pierde"), ("menos", 24.5, 20, "gana"),
    ("local", None, 3, "gana"), ("visita", None, -3, "pierde"), ("local", -3.5, 3, "pierde"), ("visita", 3.0, -3, "nula"),
    ("visita", 3.5, -3, "gana"),
])  # fmt: skip
def test_resultado(lado, linea, valor, fin):
    assert resultado(lado, linea, valor) == fin


def test_horario():
    tarde = datetime(2026, 12, 21, 23, 30, tzinfo=ESTE)
    assert proxima_corrida(tarde) == datetime.combine(date(2026, 12, 22), HORAS[0], ESTE).astimezone(UTC)
    assert toca_entrenar(datetime(2026, 12, 21, 8, 0, tzinfo=ESTE))
    assert not toca_entrenar(datetime(2026, 12, 21, 10, 15, tzinfo=ESTE))
    assert not toca_entrenar(datetime(2026, 12, 22, 8, 0, tzinfo=ESTE))


@pytest.mark.parametrize(("hora", "minuto", "espera", "tarea"), [
    (9, 0, (10, 15), "completa"), (10, 20, (11, 0), "precios"), (12, 40, (13, 0), "completa"), (18, 1, (18, 15), "completa"),
    (18, 16, (18, 30), "precios"), (22, 45, (23, 0), "precios"), (23, 1, (8, 0), "completa"),
])  # fmt: skip
def test_entre_corridas_se_revisan_precios(hora, minuto, espera, tarea):
    momento, cual = proxima_tarea(datetime(2026, 12, 22, hora, minuto, tzinfo=ESTE))
    local = momento.astimezone(ESTE)
    assert (local.hour, local.minute, cual) == (*espera, tarea)


def test_las_arriesgadas_van_aparte_y_sin_sugerir_cuanto():
    lineas = [_linea(1, mejor_cuota=4.5, prob_final=0.22, ev=-0.01), _linea(2, mejor_cuota=6.0, prob_final=0.17, ev=0.03),
              _linea(3, mejor_cuota=30.0, prob_final=0.03, ev=0.0), _linea(4, mejor_cuota=5.0, prob_final=0.15, ev=-0.25)]  # fmt: skip
    picks = s.elegir(lineas, _props(1, 2, 3, 4))
    assert [(p["jugador_id"], p["tipo"]) for p in picks] == [(2, "arriesgado"), (1, "arriesgado")]
    assert all(p["fraccion_banca"] is None and p["cuota"] for p in picks)
    assert picks[1]["razones"][0] == "Sale unas 22 de cada 100 veces: lo normal es perderla"
