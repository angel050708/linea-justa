from datetime import timedelta

import httpx
import numpy as np
import pytest
from test_bd_apoyo import AHORA, HOY, base_migrada, insertar

from motor.bd.conexion import conectar
from motor.mercado import envivo, kalshi
from motor.modelos import distribucion, parlay
from motor.modelos import vivo as m
from motor.modelos.correlacion import N
from motor.picks.boletas import liquidar_boletas
from motor.tuberia import vivo

PMF = distribucion.pmf("pts", 24.0, 34, [-2.5, 0.0, 0.0, 0.0])[0]
BASE = {"margen": 4.0, "total": 226.0, "sigma_margen": 13.7, "sigma_total": 18.5}
DIA = f"{HOY:%y}{HOY:%b}{HOY:%d}".upper()


@pytest.mark.parametrize(("periodo", "reloj", "estado", "falta"), [
    (0, "12:00", "programado", 48), (1, "7:30", "en_vivo", 43.5), (2, "0:00", "descanso", 24), (4, "0:30", "en_vivo", 0.5),
    (5, "2:00", "en_vivo", 2), (4, "0:00", "final", 0), (3, "", "en_vivo", 12),
])  # fmt: skip
def test_tiempo_restante(periodo, reloj, estado, falta):
    assert m.restante(periodo, reloj, estado) == pytest.approx(falta)


def test_antes_de_empezar_coincide_con_lo_publicado():
    media, forma = m.resto(PMF, 34, 0, 0, 34, jugado=0)
    for linea in (17.5, 23.5, 30.5):
        assert m.prob_mas(linea, 0, media, forma) == pytest.approx(distribucion.prob_mas(PMF[None], linea)[0], abs=0.015)


def _prob(lleva, periodo=3, reloj="12:00", estado="en_vivo", lado="mas", linea=23.5, minutos=17, faltas=2, marcador=(55, 52)):
    j = {"mercado": "pts", "lado": lado, "linea": linea}
    juego = {"periodo": periodo, "reloj": reloj, "estado": estado, "puntos_local": marcador[0], "puntos_visita": marcador[1]}
    return m.prob_jugada(j, juego, {"pts": lleva, "min": minutos, "faltas": faltas}, {"minutos": 34, "pmf": PMF}, BASE)


def test_sube_con_los_puntos_y_se_decide_al_pasar_la_linea():
    p = [_prob(x) for x in (4, 10, 16, 22, 24)]
    assert p == sorted(p) and 0 < p[0] < 0.2 and p[-1] == 1.0
    assert _prob(24, lado="menos") == 0.0
    assert _prob(20, estado="final") == 0.0 and _prob(20, estado="final", lado="menos") == 1.0


def test_faltas_y_paliza_bajan_lo_que_queda():
    assert _prob(14, faltas=5) < _prob(14)
    assert _prob(19, periodo=4, marcador=(110, 80)) < _prob(19, periodo=4)


def test_la_ventaja_pesa_mas_al_final():
    def gana(diferencia, periodo, reloj="6:00"):
        juego = {"puntos_local": 80 + diferencia, "puntos_visita": 80}
        return m.prob_partido("ganador", "local", None, juego, BASE, m.restante(periodo, reloj, "en_vivo"))

    assert 0.5 < gana(6, 1) < gana(6, 3) < gana(6, 4) < 1
    assert gana(-6, 4) + (1 - gana(-6, 4)) == 1 and gana(-6, 4) < 0.3


@pytest.mark.parametrize(("texto", "tipo", "esperado"), [
    ("A.Dybantsa makes a three-point shot (T.Young assists).", "threepointmade", "Triple de A. Dybantsa, asiste T. Young"),
    ("A.Thompson makes a two-point shot.", "twopointmade", "Canasta de dos de A. Thompson"),
    ("N.Claxton misses a three-point shot.", "threepointmiss", "N. Claxton falla un triple"),
    ("Defensive rebound by J.Giddey.", "rebound", "Rebote defensivo de J. Giddey"),
    ("Official timeout.", "officialtimeout", "Tiempo oficial"),
        ("A.Dybantsa makes free throw.", "freethrowmade", "A. Dybantsa mete un tiro libre"),
    ("MIA misses free throw 2 of 2.", "freethrowmiss", "MIA falla el tiro libre 2 de 2"),
    ("GSW misses a two-point shot (blocked by C.Flagg).", "twopointmiss", "GSW falla de dos, tapa C. Flagg"),
    ("DET misses a three-point shot (blocked by R.Holland II).", "threepointmiss", "DET falla un triple, tapa R. Holland II"),
    ("DAL misses a two-point shot in some new way.", "twopointmiss", "Tiro de dos fallado"),
    ("Algo nuevo que no conocemos.", "raro", None),
])  # fmt: skip
def test_jugadas_en_espanol(texto, tipo, esperado):
    assert envivo.en_espanol({"description": texto, "event_type": tipo}) == esperado


def test_el_quinteto_es_el_primero_de_la_lista_aunque_el_reloj_se_corrija():
    def cambio(reloj, local):
        return {"clock": reloj, "home": local, "away": ["V"]}

    periodos = [{"period_number": 1, "rotations": [cambio("0:01", ["Viejo"])]},
                {"period_number": 2, "rotations": [cambio("5:59", ["Nuevo"]), cambio("5:57", ["Antes"])]},
                {"period_number": 3, "rotations": []}]  # fmt: skip
    assert envivo.quintetos(periodos, 2) == {"local": ["Nuevo"], "visita": ["V"]}
    assert envivo.quintetos(periodos, 3) is None and envivo.quintetos(periodos, 4) is None


# --- proceso completo ---

ESTADO = {"status": "inprogress", "pts": 12, "period": 2, "rotations": []}
CINCO = ["Jugador Uno", "Local Dos", "Local Tres", "Local Cuatro", "Local Cinco"]


def _servidor(solicitud: httpx.Request) -> httpx.Response:
    ruta = solicitud.url.path
    if ruta.endswith("/milestones"):
        hito = {"id": "h1", "details": {"home_team_id": "eq-atl", "away_team_id": "eq-bos"},
                "primary_event_tickers": [f"KXNBAGAME-{DIA}BOSATL"]}  # fmt: skip
        return httpx.Response(200, json={"milestones": [hito]})
    if ruta.endswith("/game_stats"):
        eventos = [{"type": "basketball_play", "sequence": i, "clock": "5:00", "home_points": 2 * i, "away_points": i,
                    "event_type": "twopointmade", "description": "J.Uno makes a two-point shot.",
                    "attribution": "eq-atl"} for i in range(1, 4)]  # fmt: skip
        eventos[0] |= {"event_type": "officialtimeout", "description": "Official timeout.", "attribution": ""}
        eventos[1] |= {"event_type": "twopointmiss", "description": "BOX misses a two-point shot (blocked by J.Uno).",
                       "attribution": "eq-bos"}  # fmt: skip
        periodos = [{"period_number": 1, "events": eventos}, {"period_number": 2, "events": [], "rotations": ESTADO["rotations"]}]
        return httpx.Response(200, json={"pbp": {"periods": periodos}})
    if ruta.endswith("/structured_targets"):
        return httpx.Response(
            200, json={"structured_targets": [{"id": "u1", "name": "Jugador Uno"}, {"id": "u9", "name": "Nadie"}]}
        )
    fila = {"points": ESTADO["pts"], "rebounds": 3, "assists": 2, "minutes": 15, "starter": True, "personal_fouls": 1}
    return httpx.Response(200, json={"live_data": {"details": {
        "status": ESTADO["status"], "period": ESTADO["period"], "period_remaining_time": "6:00", "home_points": 40, "away_points": 38,
        "possession": "home", "last_updated_ts": AHORA.timestamp(), "player_stats": {"u1": fila, "u9": fila}}}})  # fmt: skip


@pytest.fixture
def con(monkeypatch):
    monkeypatch.setattr(kalshi, "_ritmo", kalshi._Ritmo(10_000))
    monkeypatch.setitem(ESTADO, "status", "inprogress")
    monkeypatch.setitem(ESTADO, "pts", 12)
    monkeypatch.setitem(ESTADO, "rotations", [])
    cero = np.zeros((N, N)).tolist()
    tabla = {"mismo": np.eye(N).tolist(), "companeros": cero, "rivales": cero, "margen": [0.0] * N, "total": [0.0] * N}
    monkeypatch.setattr(parlay, "correlaciones", lambda _: tabla)
    with base_migrada() as url, conectar(url) as c:
        for i, abrev in ((1, "ATL"), (2, "BOS")):
            insertar(c, "equipos", id=i, abrev=abrev, nombre=abrev, ciudad="x", color="#000", color_alt="#fff")
        insertar(c, "jugadores", id=11, nombre="Jugador Uno", posicion="G", equipo_id=1, nombre_busqueda="jugador uno")
        insertar(c, "partidos", id=100, temporada=2027, fecha=HOY, inicio=AHORA - timedelta(hours=1), local_id=1, visita_id=2,
                 estado="programado")  # fmt: skip
        c.execute("insert into corridas (tipo) values ('diaria')")
        insertar(c, "proyecciones_partido", partido_id=100, corrida_id=1, puntos_local=115, puntos_visita=111, prob_local=0.6,
                 ritmo=99, **BASE)  # fmt: skip
        for s, media in (("pts", 24.0), ("reb", 5.0), ("ast", 5.0), ("fg3", 2.0)):
            insertar(c, "proyecciones", partido_id=100, jugador_id=11, estadistica=s, corrida_id=1, equipo_id=1, rival_id=2,
                     es_local=True, media=media, minutos=34, prob_jugar=0.98, estado_jugador="disponible",
                     pmf=distribucion.pmf(s, media, 34, [-2.5, 0, 0, 0.0])[0].tolist(), linea_referencia=1.5, prob_mas=0.5,
                     promedio_temporada=1, promedio_10=1, factores="[]")  # fmt: skip
        insertar(c, "usuarios", usuario="ana", nombre="Ana", clave_hash="x")
        c.commit()
        yield c


def _vuelta(con):
    with httpx.Client(base_url=kalshi.URL, transport=httpx.MockTransport(_servidor)) as c:
        return vivo.Seguidor().vuelta(con, c, AHORA)


def _boleta(con, *jugadas):
    b = insertar(con, "boletas", usuario_id=1, cuota=3, prob_inicial=0.3)["id"]
    for n, (jugador, mercado, lado, linea) in enumerate(jugadas, 1):
        insertar(con, "boleta_jugadas", boleta_id=b, orden=n, partido_id=100, jugador_id=jugador, equipo_id=1, mercado=mercado,
                 lado=lado, linea=linea, cuota=1.9, prob_inicial=0.5)  # fmt: skip
    filas = con.execute("select * from boleta_jugadas where boleta_id = %s order by orden", (b,)).fetchall()
    return {"id": b, "jugadas": filas}


def test_guarda_marcador_jugadores_y_jugadas(con):
    assert _vuelta(con) == 1
    p = con.execute("select * from vivo_partidos").fetchone()
    assert (p["estado"], p["periodo"], p["reloj"], p["puntos_local"], p["posesion"]) == ("en_vivo", 2, "6:00", 40, "local")
    assert p["ultima_jugada"] == "Canasta de dos de J. Uno" and [j["orden"] for j in p["jugadas"]] == [3, 2, 1]
    assert p["por_periodo"] == [{"periodo": 1, "local": 6, "visita": 3}] and 0.5 < p["prob_local"] < 0.8
    (j,) = con.execute("select * from vivo_jugadores").fetchall()
    assert (j["jugador_id"], j["pts"], j["min"]) == (11, 12, 15) and 18 < j["proyeccion"]["pts"] < 32


def test_cada_jugada_dice_de_que_equipo_es(con):
    _vuelta(con)
    jugadas = con.execute("select jugadas from vivo_partidos").fetchone()["jugadas"]
    assert [(j["equipoId"], j["texto"]) for j in jugadas] == [
        (1, "Canasta de dos de J. Uno"), (2, "BOS falla de dos, tapa J. Uno"), (None, "Tiempo oficial")]  # fmt: skip


def _cancha(con):
    _vuelta(con)
    return con.execute("select en_cancha from vivo_jugadores where jugador_id = 11").fetchone()["en_cancha"]


def test_quien_esta_en_cancha(con, monkeypatch):
    for i, nombre in enumerate([*CINCO[1:], "Local Seis"], 12):
        insertar(con, "jugadores", id=i, nombre=nombre, posicion="G", equipo_id=1, nombre_busqueda=nombre.lower())
    con.commit()

    def rotan(*local):
        monkeypatch.setitem(ESTADO, "rotations", [{"clock": "5:00", "home": list(local), "away": []}])

    assert _cancha(con) is None  # Sin cambios en el periodo todavía no se sabe.
    rotan(*CINCO)
    assert _cancha(con) is True
    rotan(*CINCO[1:], "Local Seis")
    assert _cancha(con) is False
    rotan(*CINCO[1:], "Alguien Sin Ficha")  # Con uno sin identificar no se manda a nadie a la banca.
    assert _cancha(con) is None
    rotan(*CINCO)
    monkeypatch.setitem(ESTADO, "status", "halftime")
    assert _cancha(con) is None


def test_al_empezar_el_partido_estan_los_titulares():
    juego, equipos = {"estado": "en_vivo", "periodo": 1}, {1: {1, 2, 3, 4, 5}, 2: {6, 7}}
    assert vivo.Seguidor._en_cancha(None, {}, juego, None, equipos) == {1: {1, 2, 3, 4, 5}}
    assert vivo.Seguidor._en_cancha(None, {}, {**juego, "periodo": 2}, None, equipos) == {}


def test_boletas_en_vivo_y_su_resultado(con, monkeypatch):
    _vuelta(con)
    b = _boleta(con, (11, "pts", "mas", 19.5), (None, "ganador", "local", None))
    r = m.prob_boletas(con, [b])[b["id"]]
    assert [j["actual"] for j in r["jugadas"]] == [12.0, 2.0] and 0 < r["prob"] < min(j["prob"] for j in r["jugadas"])
    monkeypatch.setitem(ESTADO, "status", "closed")
    monkeypatch.setitem(ESTADO, "pts", 25)
    assert _vuelta(con) == 0
    assert con.execute("select resultado from boletas").fetchone()["resultado"] == "gana"
    # El acta oficial corrige a la estadística de anoche.
    insertar(con, "jugador_partidos", jugador_id=11, partido_id=100, temporada=2027, fecha=HOY, equipo_id=1, rival_id=2, es_local=True,
             titular=True, min=33, pts=19, reb=1, ast=1, fg3=1, stl=0, blk=0, tov=0, fga=10, fta=2)  # fmt: skip
    liquidar_boletas(con, [100])
    assert con.execute("select resultado from boletas").fetchone()["resultado"] == "pierde"


def test_un_fallo_de_la_fuente_no_borra_lo_ultimo(con):
    _vuelta(con)
    with httpx.Client(base_url=kalshi.URL, transport=httpx.MockTransport(lambda s: _servidor(s) if "milestones" in s.url.path else
                                                                         httpx.Response(503))) as c:  # fmt: skip
        assert vivo.Seguidor().vuelta(con, c, AHORA) == 1
    assert con.execute("select puntos_local from vivo_partidos").fetchone()["puntos_local"] == 40


def test_sin_partidos_no_consulta_nada(con):
    con.execute("update partidos set inicio = now() + interval '5 hours'")
    con.commit()
    with httpx.Client(transport=httpx.MockTransport(lambda _: pytest.fail("no debía consultar"))) as c:
        assert vivo.Seguidor().vuelta(con, c, AHORA) == 0
