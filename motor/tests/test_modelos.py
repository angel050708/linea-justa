import numpy as np
import pytest

from motor.modelos import correlacion as c
from motor.modelos import distribucion as d
from motor.modelos.jugadas import probabilidad

COEF = [-2.5, 0.0, 0.0, 0.0]
PARTIDO = {"margen": 4.0, "total": 225.0, "sigma_margen": 13.0, "sigma_total": 18.0, "prob_local": 0.62}


def test_la_pmf_suma_uno_y_respeta_la_media():
    tabla = d.pmf("pts", [4.0, 25.0], [15, 34], COEF)
    np.testing.assert_allclose(tabla.sum(axis=1), 1)
    np.testing.assert_allclose(tabla @ np.arange(tabla.shape[1]), [4.0, 25.0], rtol=0.01)


def test_el_empate_se_devuelve():
    tabla = np.array([[0.2, 0.3, 0.1, 0.4]])
    assert d.prob_mas(tabla, 2)[0] == pytest.approx(0.4 / 0.9)
    assert d.prob_mas(tabla, 1.5)[0] == pytest.approx(0.5)


def test_la_linea_equilibrada_queda_junto_a_la_mediana():
    assert d.linea_equilibrada(np.array([[0.1, 0.35, 0.3, 0.25]]))[0] == 1.5


def test_recupera_la_dispersion_simulada():
    azar = np.random.default_rng(0)
    media, minutos = azar.uniform(8, 28, 8000), azar.uniform(20, 36, 8000)
    n = 1 / 0.12
    real = azar.negative_binomial(n, n / (n + media))
    tabla = d.pmf("pts", media, minutos, d.ajustar(real, media, minutos))
    z = d.puntaje_normal(tabla, real, azar)
    assert abs(z.mean()) < 0.04 and abs(z.std() - 1) < 0.04


def test_el_desplazamiento_recupera_la_frecuencia_observada():
    azar = np.random.default_rng(1)
    tabla = d.pmf("pts", np.full(20000, 20.0), np.full(20000, 32.0), [*COEF[:3], 0.1])
    real = (azar.random((20000, 1)) > np.cumsum(tabla, axis=1)).sum(axis=1)
    sin_mover = d.pmf("pts", np.full(20000, 20.0), np.full(20000, 32.0), COEF)
    assert d.medir_desplazamiento(sin_mover, real, 19.5) == pytest.approx(0.1, abs=0.025)


def test_ambos_lados_suman_uno_en_cada_mercado():
    for mercado, a, b, la, lb in (
        ("ganador", "local", "visita", None, None),
        ("total", "mas", "menos", 224, 224),
        ("handicap", "local", "visita", -3.0, 3.0),
        ("handicap", "local", "visita", 2.5, -2.5),
    ):
        suma = probabilidad(mercado, a, la, partido=PARTIDO) + probabilidad(mercado, b, lb, partido=PARTIDO)
        assert suma == pytest.approx(1)


def test_dar_puntos_es_mas_dificil_que_recibirlos():
    dar, recibir = (probabilidad("handicap", "local", x, partido=PARTIDO) for x in (-6.5, 6.5))
    assert dar < 0.5 < recibir


@pytest.mark.parametrize(("mercado", "lado", "linea"), [("ganador", "mas", None), ("total", "mas", None), ("pts", "mas", 10.3)])
def test_rechaza_jugadas_imposibles(mercado, lado, linea):
    with pytest.raises(ValueError):
        probabilidad(mercado, lado, linea, pmf=[0.5, 0.5], partido=PARTIDO)


def _tabla(**cambios):
    n = c.N
    base = {
        "mismo": np.eye(n),
        "companeros": np.zeros((n, n)),
        "rivales": np.zeros((n, n)),
        "margen": np.zeros(n),
        "total": np.zeros(n),
    }
    return {k: np.asarray(v).tolist() for k, v in (base | cambios).items()}


def _pata(jugador=1, mercado="pts", prob=0.6, signo=1, partido=1, equipo=10):
    return {
        "partido_id": partido,
        "equipo_id": equipo,
        "jugador_id": jugador,
        "local_id": 10,
        "mercado": mercado,
        "prob": prob,
        "signo": signo,
    }


def test_partidos_distintos_son_independientes():
    assert c.conjunta(_tabla(), [_pata(), _pata(2, partido=2, prob=0.5)]) == pytest.approx(0.3)


def test_la_correlacion_positiva_sube_la_conjunta_y_el_lado_contrario_la_baja():
    mismo = np.eye(c.N)
    i, j = c.IDX["pts"], c.IDX["pra"]
    mismo[i, j] = mismo[j, i] = 0.9
    tabla = _tabla(mismo=mismo)
    juntos = c.conjunta(tabla, [_pata(), _pata(mercado="pra")])
    opuestos = c.conjunta(tabla, [_pata(), _pata(mercado="pra", signo=-1)])
    assert 0.5 < juntos <= 0.6 and opuestos < 0.3


def test_matriz_incoherente_no_rompe():
    mal = np.full((c.N, c.N), -0.9)
    np.fill_diagonal(mal, 1)
    p = c.conjunta(_tabla(mismo=mal), [_pata(mercado=m) for m in ("pts", "reb", "ast", "fg3")])
    assert 0 < p < 0.6
