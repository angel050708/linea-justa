"""De la respuesta de cada bolsa a picks y parlays, contra PostgreSQL."""

import json
from datetime import timedelta

import httpx
import numpy as np
import pytest
from test_bd_apoyo import AHORA, HOY, base_migrada, insertar

from motor.bd.conexion import conectar
from motor.mercado import captura, evaluar, implicita, kalshi, polymarket
from motor.mercado.evaluar import Evaluador
from motor.modelos import distribucion, parlay
from motor.modelos.correlacion import N
from motor.picks import sugerir
from motor.tuberia import precios

COEF = [-2.5, 0.0, 0.0, 0.0]
DIA = f"{HOY:%y}{HOY:%b}{HOY:%d}".upper()
EQUIPOS = {1: ("ATL", "Hawks"), 2: ("BOS", "Celtics"), 3: ("NY", "Knicks"), 4: ("WSH", "Wizards")}


def _pmf(media):
    return distribucion.pmf("pts", media, 33, COEF)[0]


# --- distribución implícita ---


def test_pasa_por_las_lineas_del_mercado():
    puntos = [(14.5, 0.85), (19.5, 0.62), (24.5, 0.34), (29.5, 0.14)]
    pmf = implicita.de_conteo(_pmf(18.0), puntos)
    assert pmf.sum() == pytest.approx(1) and (pmf >= 0).all()
    for linea, p in puntos:
        assert distribucion.prob_mas(pmf[None], linea)[0] == pytest.approx(p, abs=0.03)


def test_con_una_sola_linea_mueve_el_centro_sin_deformar():
    pmf = implicita.de_conteo(_pmf(18.0), [(19.5, 0.62)])
    ancho = lambda p: np.sqrt(p @ np.arange(len(p)) ** 2 - (p @ np.arange(len(p))) ** 2)  # noqa: E731
    assert distribucion.prob_mas(pmf[None], 19.5)[0] == pytest.approx(0.62, abs=0.005)
    assert ancho(pmf) == pytest.approx(ancho(_pmf(21.8)), rel=0.12)


def test_margen_implicito():
    from scipy.stats import norm

    media, sigma = implicita.de_normal([(x, float(norm.sf((x - 4) / 12))) for x in (-3.5, 0, 2.5, 6.5)], 13.7)
    assert media == pytest.approx(4, abs=0.2) and sigma == pytest.approx(12, abs=0.6)


@pytest.mark.parametrize("peso", [0.0, 1.0])
def test_los_extremos_de_la_mezcla(peso):
    a, b = _pmf(18.0), _pmf(24.0)
    np.testing.assert_allclose(implicita.mezcla_conteo(a, b, peso), a if peso else b, atol=1e-4)


# --- lectura de cada bolsa ---


def _kalshi(ticker, nombre, linea, compra, venta, **extra):
    return {"ticker": ticker, "yes_sub_title": nombre, "floor_strike": linea, "yes_bid_dollars": f"{compra:.4f}",
            "yes_ask_dollars": f"{venta:.4f}", "yes_bid_size_fp": "500.00", "yes_ask_size_fp": "400.00", **extra}  # fmt: skip


def _poly(tipo, pregunta, lados, compra, venta, linea=None):
    return {"sportsMarketType": tipo, "question": pregunta, "outcomes": json.dumps(lados), "bestBid": compra,
            "bestAsk": venta, "line": linea, "acceptingOrders": True}  # fmt: skip


def _servidor_kalshi(solicitud: httpx.Request) -> httpx.Response:
    serie = solicitud.url.params["series_ticker"]
    evento = f"{serie}-{DIA}BOSATL"
    mercados = {
        "KXNBAPTS": [
            _kalshi(f"{evento}-ATLJUGADOR1-20", "Jugador Uno: 20+", 19.5, 0.49, 0.51),
            _kalshi(f"{evento}-ATLJUGADOR1-25", "Jugador Uno: 25+", 24.5, 0.24, 0.26),
            _kalshi(f"{evento}-ATLNADIE-25", "Nadie Conocido: 25+", 24.5, 0.24, 0.26),
            _kalshi(f"{evento}-ATLJUGADOR1-30", "Jugador Uno: 30+", 29.5, 0.02, 0.40),
        ],
        "KXNBAGAME": [_kalshi(f"{evento}-ATL", "Atlanta", None, 0.58, 0.60), _kalshi(f"{evento}-BOS", "Boston", None, 0.40, 0.42)],
        "KXNBASPREAD": [_kalshi(f"{evento}-BOS3", "Boston wins by over 3.5 points", 3.5, 0.30, 0.32)],
    }.get(serie, [])  # fmt: skip
    if serie == "KXNBAPTS":
        otro = f"{serie}-{DIA}WASNYK"
        mercados.append(_kalshi(f"{otro}-NYKJUGADOR3-20", "Jugador Tres: 20+", 19.5, 0.44, 0.46))
    return httpx.Response(200, json={"markets": mercados, "cursor": ""})


def _servidor_poly(_: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"events": [
        {"slug": f"nba-bos-atl-{HOY}", "markets": [
            _poly("points", "Jugador Uno: Points O/U 19.5", ["Yes", "No"], 0.42, 0.44, 19.5),
            _poly("spreads", "Spread: Hawks (-2.5)", ["Hawks", "Celtics"], 0.50, 0.52, -2.5),
            _poly("moneyline", "Celtics vs. Hawks", ["Celtics", "Hawks"], 0.40, 0.42),
            _poly("points", "Jugador Uno: Points O/U 22.5", ["Yes", "No"], None, 0.44, 22.5)]},
        {"slug": "nba-2027-champion", "markets": [_poly("moneyline", "x", ["a", "b"], 0.4, 0.5)]},
    ]})  # fmt: skip


@pytest.fixture
def con(monkeypatch):
    monkeypatch.setattr(kalshi, "_ritmo", kalshi._Ritmo(10_000))  # el servidor es falso: no hay límite que respetar
    for modulo, url, servidor in ((kalshi, kalshi.URL, _servidor_kalshi), (polymarket, polymarket.URL, _servidor_poly)):
        cliente = lambda url=url, s=servidor: httpx.Client(base_url=url, transport=httpx.MockTransport(s))  # noqa: E731
        monkeypatch.setattr(modulo, "cliente", cliente)
    cero = np.zeros((N, N)).tolist()
    tabla = {"mismo": np.eye(N).tolist(), "companeros": cero, "rivales": cero, "margen": [0.0] * N, "total": [0.0] * N}
    for modulo in (precios, sugerir, parlay):
        monkeypatch.setattr(modulo, "correlaciones", lambda _: tabla)
    with base_migrada() as url, conectar(url) as c:
        _sembrar(c)
        yield c


def _sembrar(c):
    for i, (abrev, nombre) in EQUIPOS.items():
        insertar(c, "equipos", id=i, abrev=abrev, nombre=nombre, ciudad="x", color="#000", color_alt="#fff")
    for i, nombre, equipo in ((11, "Jugador Uno", 1), (12, "Jugador Dos Jr.", 2), (13, "Jugador Tres", 3)):
        insertar(c, "jugadores", id=i, nombre=nombre, posicion="G", equipo_id=equipo, nombre_busqueda=nombre.lower())
    c.execute("insert into corridas (tipo, estado) values ('diaria', 'ok')")
    for pid, local, visita, jugador in ((100, 1, 2, 11), (200, 3, 4, 13)):
        insertar(c, "partidos", id=pid, temporada=2027, fecha=HOY, inicio=AHORA + timedelta(hours=5), local_id=local,
                 visita_id=visita, estado="programado")  # fmt: skip
        insertar(c, "proyecciones_partido", partido_id=pid, corrida_id=1, puntos_local=112, puntos_visita=110, margen=2,
                 total=222, sigma_margen=13.7, sigma_total=18.5, prob_local=0.56, ritmo=99)  # fmt: skip
        insertar(c, "proyecciones", partido_id=pid, jugador_id=jugador, estadistica="pts", corrida_id=1, equipo_id=local,
                 rival_id=visita, es_local=True, media=21, minutos=33, prob_jugar=0.98, estado_jugador="disponible",
                 pmf=_pmf(21.0).tolist(), linea_referencia=20.5, prob_mas=0.5, promedio_temporada=21, promedio_10=22,
                 factores="[]")  # fmt: skip
    c.commit()


def _vigentes(con, casa):
    return {(f["jugador_id"], f["mercado"], f["linea"], f["lado"]): f["cuota"] for f in con.execute(
        "select * from cuotas_vigentes where casa = %s", (casa,))}  # fmt: skip


def test_kalshi_entra_con_comision_y_los_dos_lados(con):
    captura.capturar(con, AHORA)
    v = _vigentes(con, "kalshi")
    assert v[(11, "pts", 19.5, "mas")] == pytest.approx(1 / (0.51 + 0.07 * 0.51 * 0.49), abs=1e-3)
    assert v[(11, "pts", 19.5, "menos")] == pytest.approx(1 / (0.51 + 0.07 * 0.51 * 0.49), abs=1e-3)
    assert (11, "pts", 29.5, "mas") not in v, "una diferencia de 38 centavos no es un precio"
    assert {
        (None, "handicap", -3.5, "visita"),
        (None, "handicap", 3.5, "local"),
        (None, "ganador", None, "local"),
    } <= set(v)
    fila = con.execute("select sin_emparejar from capturas where casa = 'kalshi'").fetchone()
    assert fila["sin_emparejar"] == 1


def test_polymarket_orienta_bien_cada_lado(con):
    captura.capturar(con, AHORA)
    v = _vigentes(con, "polymarket")
    justa = lambda p: pytest.approx(1 / (p + 0.05 * p * (1 - p)), abs=1e-3)  # noqa: E731
    assert v[(None, "handicap", -2.5, "local")] == justa(0.52) and v[(None, "handicap", 2.5, "visita")] == justa(0.50)
    assert v[(None, "ganador", None, "visita")] == justa(0.42) and v[(None, "ganador", None, "local")] == justa(0.60)
    assert (11, "pts", 22.5, "mas") not in v


def test_repetir_la_captura_no_duplica_y_retira_lo_que_ya_no_cotiza(con, monkeypatch):
    captura.capturar(con, AHORA)
    cambios = con.execute("select count(*) as n from cuotas").fetchone()["n"]
    captura.capturar(con, AHORA + timedelta(minutes=30))
    assert con.execute("select count(*) as n from cuotas").fetchone()["n"] == cambios
    vacio = httpx.MockTransport(lambda _: httpx.Response(200, json={"markets": [], "cursor": ""}))
    monkeypatch.setattr(kalshi, "cliente", lambda: httpx.Client(base_url=kalshi.URL, transport=vacio))
    captura.capturar(con, AHORA + timedelta(minutes=60))
    assert not _vigentes(con, "kalshi") and _vigentes(con, "polymarket")


def test_una_bolsa_caida_no_borra_sus_precios_ni_frena_a_la_otra(con, monkeypatch):
    captura.capturar(con, AHORA)
    roto = httpx.MockTransport(lambda _: httpx.Response(503))
    monkeypatch.setattr(kalshi, "cliente", lambda: httpx.Client(base_url=kalshi.URL, transport=roto))
    captura.capturar(con, AHORA + timedelta(minutes=30))
    assert _vigentes(con, "kalshi") and _vigentes(con, "polymarket")
    assert con.execute("select error from capturas order by id desc limit 2").fetchall()[1]["error"] == "HTTPStatusError"


@pytest.mark.parametrize(("horas", "cuenta"), [(1, True), (9, False)])
def test_un_precio_viejo_no_entra_al_precio_justo(con, horas, cuenta):
    for lado, cuota in (("mas", 1.30), ("menos", 3.60)):
        insertar(con, "cuotas", partido_id=100, jugador_id=11, mercado="pts", linea=19.5, lado=lado, casa="fanduel",
                 cuota=cuota, capturada=AHORA - timedelta(hours=horas))  # fmt: skip
    con.commit()
    captura.capturar(con, AHORA)
    assert bool(_vigentes(con, "fanduel")) is cuenta


# --- precio justo ---


def test_el_precio_justo_sigue_al_mercado_y_no_al_modelo(con):
    con.execute("update proyecciones set pmf = %s", (_pmf(30.0).tolist(),))
    captura.capturar(con, AHORA)
    r = Evaluador(con, [100]).evaluar(100, 11, "pts", "mas", 19.5, 2.0)
    assert r["prob_modelo"] > 0.85 and r["prob_mercado"] == pytest.approx(0.465, abs=0.01)
    assert r["prob_mercado"] < r["prob_final"] < 0.56


def test_valora_una_linea_que_nadie_cotiza(con):
    captura.capturar(con, AHORA)
    ev = Evaluador(con, [100])
    p = [ev.evaluar(100, 11, "pts", "mas", x, 2.0)["prob_mercado"] for x in (17.5, 19.5, 21.5, 24.5)]
    assert p == sorted(p, reverse=True) and all(0.1 < x < 0.8 for x in p)
    ambos = [ev.evaluar(100, None, "handicap", lado, x, 2.0)["prob_final"] for lado, x in (("local", -1.5), ("visita", 1.5))]
    assert sum(ambos) == pytest.approx(1, abs=1e-6)


def test_sin_mercado_queda_el_modelo_y_se_nota(con):
    r = Evaluador(con, [200]).evaluar(200, 13, "pts", "mas", 20.5, 2.0)
    assert r["prob_mercado"] is None and r["prob_final"] == r["prob_modelo"]
    assert Evaluador(con, [200]).evaluar(200, 11, "pts", "mas", 20.5, 2.0) is None


# --- corrida completa de precios ---


def test_aplicar_publica_y_conserva_el_primer_precio(con):
    precios.aplicar(con, 1, AHORA)
    fila = con.execute("select con_mercado, pmf <> pmf_modelo as cambio from proyecciones where jugador_id = 11").fetchone()
    assert fila == {"con_mercado": True, "cambio": True}
    pick = con.execute("select * from picks where not solo_parlay and tipo = 'valor' and jugador_id = 11").fetchone()
    assert pick["casa"] == "polymarket" and pick["lado"] == "mas" and pick["cuota_publicada"] == pick["cuota"]
    con.execute("update picks set cuota_publicada = 2.5, precio_en = now() - interval '1 hour'")
    precios.aplicar(con, 1, AHORA + timedelta(minutes=30))
    despues = con.execute("select cuota, cuota_publicada from picks where id = %s", (pick["id"],)).fetchone()
    assert despues == {"cuota": pick["cuota"], "cuota_publicada": 2.5}


def test_repetir_la_mezcla_no_la_acumula(con):
    precios.aplicar(con, 1, AHORA)
    antes = con.execute("select pmf from proyecciones where jugador_id = 11").fetchone()["pmf"]
    precios.aplicar(con, 1, AHORA + timedelta(minutes=30))
    assert con.execute("select pmf from proyecciones where jugador_id = 11").fetchone()["pmf"] == pytest.approx(antes)


# --- parlay por cuota ---


def test_llega_a_la_cuota_pedida_con_un_partido_por_pata(con):
    captura.capturar(con, AHORA)
    r = sugerir.sugerir(con, HOY, 4.0, 3, None, None)
    assert r["opciones"]
    for o in r["opciones"]:
        assert 4.0 <= o["cuota"] <= 4.0 * 1.3 and len({p["partido_id"] for p in o["patas"]}) == len(o["patas"]) >= 2
        assert o["cuota"] == pytest.approx(np.prod([p["cuota"] for p in o["patas"]]))
        assert o["ev"] == pytest.approx(o["prob_conjunta"] * o["cuota"] - 1)


def test_con_las_lineas_de_tu_casa(con):
    captura.capturar(con, AHORA)
    mias = [{"partido_id": p, "jugador_id": j, "mercado": "pts", "lado": "mas", "linea": 19.5, "cuota": 2.2}
            for p, j in ((100, 11), (200, 13))]  # fmt: skip
    r = sugerir.sugerir(con, HOY, 4.5, 4, None, mias)
    assert {p["cuota"] for p in r["opciones"][0]["patas"]} == {2.2} and r["opciones"][0]["ev"] > 0


@pytest.mark.parametrize(("objetivo", "patas", "texto"), [(50.0, 2, "no se llega"), (4.0, 3, None)])
def test_explica_cuando_no_se_puede(con, objetivo, patas, texto):
    captura.capturar(con, AHORA)
    mensaje = sugerir.sugerir(con, HOY, objetivo, patas, None, None)["mensaje"]
    assert (texto in mensaje) if texto else (mensaje is None or "no se llega" not in mensaje)


def test_sin_precios_lo_dice(con):
    assert "Todavía no hay precios" in sugerir.sugerir(con, HOY, 3.0, 3, None, None)["mensaje"]


def test_todas_las_patas_son_de_la_misma_casa(con):
    captura.capturar(con, AHORA)
    for o in sugerir.sugerir(con, HOY, 4.0, 4, None, None)["opciones"]:
        precios_casa = set(_vigentes(con, o["casa"]).items())
        for p in o["patas"]:
            assert ((p["jugador_id"], p["mercado"], p["linea"], p["lado"]), p["cuota"]) in precios_casa


def test_con_un_solo_partido_avisa_que_la_casa_puede_pagar_menos(con):
    con.execute("delete from proyecciones where partido_id = 200")
    con.execute("delete from proyecciones_partido where partido_id = 200")
    captura.capturar(con, AHORA)
    r = sugerir.sugerir(con, HOY, 3.0, 3, None, None)
    assert r["opciones"] and "mismo partido" in r["mensaje"]


def test_un_precio_que_contradice_a_la_referencia_no_es_un_regalo(con):
    captura.capturar(con, AHORA)
    con.execute("update cuotas_vigentes set cuota = case lado when 'mas' then 3.6 else 1.3 end"
                " where casa = 'polymarket' and jugador_id = 11")  # fmt: skip
    con.execute("update cuotas_vigentes set cuota = case lado when 'local' then 3.4 else 1.3 end"
                " where casa = 'polymarket' and mercado = 'ganador'")  # fmt: skip
    evaluar.publicar(con, [100, 200])
    quedan = {f["mercado"] for f in con.execute("select mercado from cuotas_vigentes where casa = 'polymarket'")}
    assert quedan == {"handicap"}
    assert con.execute("select max(ev) as m from lineas_mercado").fetchone()["m"] < 0.15


def test_varias_jugadas_de_tu_casa_en_un_mismo_partido(con):
    captura.capturar(con, AHORA)
    base = {"partido_id": 100, "linea": 19.5, "cuota": 2.1}
    mias = [{**base, "jugador_id": 11, "mercado": "pts", "lado": "mas"},
            {**base, "jugador_id": None, "mercado": "handicap", "lado": "local", "linea": -2.5}]  # fmt: skip
    r = sugerir.sugerir(con, HOY, 4.0, 3, None, mias)
    assert len(r["opciones"][0]["patas"]) == 2 and "mismo partido" in r["mensaje"]


def test_en_un_mismo_partido_no_repite_la_idea_ni_presume_la_correlacion(con):
    captura.capturar(con, AHORA)
    base = {"partido_id": 100, "jugador_id": None}
    mias = [{**base, "mercado": "ganador", "lado": "local", "linea": None, "cuota": 2.0},
            {**base, "mercado": "handicap", "lado": "local", "linea": -2.5, "cuota": 2.2}]  # fmt: skip
    assert sugerir.sugerir(con, HOY, 4.0, 3, None, mias)["opciones"] == []
    mias[1] = {**base, "jugador_id": 11, "mercado": "pts", "lado": "mas", "linea": 19.5, "cuota": 2.1}
    (o,) = sugerir.sugerir(con, HOY, 4.0, 3, None, mias)["opciones"]
    assert o["ev"] <= o["prob_independiente"] * o["cuota"] - 1 + 1e-9
