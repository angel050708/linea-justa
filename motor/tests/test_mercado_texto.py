import time

import pytest

from motor.mercado.texto import interpretar

EQUIPOS = [
    {"id": i, "abrev": a, "nombre": n, "ciudad": c, "partido_id": p, "es_local": local}
    for i, a, n, c, p, local in (
        (1, "BOS", "Celtics", "Boston", 100, True), (2, "LAC", "Clippers", "LA", 100, False),
        (3, "DAL", "Mavericks", "Dallas", 200, True), (4, "NY", "Knicks", "New York", 200, False),
    )
]  # fmt: skip
PLANTEL = {
    10: ("Luka Dončić", 3), 11: ("Jayson Tatum", 1), 12: ("Jaylen Brown", 1), 13: ("Derrick Jones Jr.", 2),
    14: ("Kai Jones", 3), 15: ("Stephen Curry", 4), 16: ("P.J. Washington", 3),
    17: ("Shai Gilgeous-Alexander", 4),
}  # fmt: skip
JUGADORES = [{"id": i, "nombre": n, "equipo_id": e, "partido_id": EQUIPOS[e - 1]["partido_id"]} for i, (n, e) in PLANTEL.items()]


def leer(texto):
    filas, malas = interpretar(texto, JUGADORES, EQUIPOS)
    cortas = [(f.jugador_id or f.equipo_id, f.mercado, f.lado, f.linea, round(f.cuota, 2)) for f in filas]
    return cortas, [m.motivo for m in malas]


DONCIC_MAS = (10, "pts", "mas", 33.5, 1.87)
DONCIC_AMBOS = [DONCIC_MAS, (10, "pts", "menos", 33.5, 1.95)]
TATUM = (11, "pts", "mas", 26.5, 1.9)


@pytest.mark.parametrize(
    ("texto", "filas"),
    [
        ("Luka Doncic Más de 33.5 puntos 1.87", [DONCIC_MAS]),
        ("Luka Dončić mas de 33,5 puntos 1,87", [DONCIC_MAS]),
        ("L. Doncic o33.5 pts -115", [(10, "pts", "mas", 33.5, 1.87)]),
        ("Doncic Over 33.5 Points 1.87 Under 33.5 1.95", DONCIC_AMBOS),
        ("Doncic 33.5 puntos Más 1.87 Menos 1.95", DONCIC_AMBOS),
        ("Doncic, Luka - Puntos: Más de 33.5 @ 1.87", [DONCIC_MAS]),
        ("Luka Doncic 25+ puntos 2.10", [(10, "pts", "mas", 24.5, 2.1)]),
        ("Tatum Más 2.5 triples +150", [(11, "fg3", "mas", 2.5, 2.5)]),
        ("Tatum menos de 3.5 tiros de 3 puntos 1.60", [(11, "fg3", "menos", 3.5, 1.6)]),
        ("Jayson Tatum Over 2.5 3-Pointers Made 1.72", [(11, "fg3", "mas", 2.5, 1.72)]),
        ("Tatum puntos + rebotes + asistencias más de 40.5 1.83", [(11, "pra", "mas", 40.5, 1.83)]),
        ("Tatum Pts+Reb o35.5 -110", [(11, "pr", "mas", 35.5, 1.91)]),
        ("Tatum P+R+A under 41.5 1.9", [(11, "pra", "menos", 41.5, 1.9)]),
        ("P.J. Washington over 7.5 rebounds 1.8", [(16, "reb", "mas", 7.5, 1.8)]),
        ("Gilgeous-Alexander más de 5.5 asistencias 2", [(17, "ast", "mas", 5.5, 2.0)]),
        ("Derrick Jones Jr. menos 9.5 puntos 1.85", [(13, "pts", "menos", 9.5, 1.85)]),
        ("Luka Doncic\nPuntos\nMás de 33.5\n1.87\nMenos de 33.5\n1.95", DONCIC_AMBOS),
        ("Luka Doncic (DAL)\n19:30\nPuntos\n33.5\nMás Menos\n1.87 1.95", DONCIC_AMBOS),
        (
            "Rebotes\nMás Menos\nJaylen Brown 8.5 1.87 1.95",
            [(12, "reb", "mas", 8.5, 1.87), (12, "reb", "menos", 8.5, 1.95)],
        ),
        (
            "Total de triples\nTatum más de 2.5 1.50\nCurry menos de 4.5 2.50",
            [(11, "fg3", "mas", 2.5, 1.5), (15, "fg3", "menos", 4.5, 2.5)],
        ),
        (
            "Puntos del jugador\nJayson Tatum 20+ 1.20 30+ 2.75",
            [(11, "pts", "mas", 19.5, 1.2), (11, "pts", "mas", 29.5, 2.75)],
        ),
        ("Jayson Tatum Total de puntos Más (26.5) 1.90", [TATUM]),
        ("Tatum puntos más de 26.5 1.90 rebotes más de 8.5 1.80", [TATUM, (11, "reb", "mas", 8.5, 1.8)]),
        (
            "Ganador del partido\nBoston Celtics 1.45\nClippers 2.80",
            [(1, "ganador", "local", None, 1.45), (2, "ganador", "visita", None, 2.8)],
        ),
        ("Celtics ML -220", [(1, "ganador", "local", None, 1.45)]),
        ("BOS -6.5 1.91\nLAC +6.5 1.91", [(1, "handicap", "local", -6.5, 1.91), (2, "handicap", "visita", 6.5, 1.91)]),
        (
            "Hándicap\nCeltics -6.5 1.91 Clippers +6.5 1.95",
            [(1, "handicap", "local", -6.5, 1.91), (2, "handicap", "visita", 6.5, 1.95)],
        ),
        ("Spread\nNueva York -3 -110", [(4, "handicap", "visita", -3.0, 1.91)]),
        (
            "Celtics vs Clippers\nTotal de puntos\nMás de 224.5 1.90\nMenos de 224.5 1.92",
            [(None, "total", "mas", 224.5, 1.9), (None, "total", "menos", 224.5, 1.92)],
        ),
        ("Dallas Mavericks @ New York Knicks - Total points Over 231.5 -105", [(None, "total", "mas", 231.5, 1.95)]),
        (
            "Ganador\nCeltics vs Clippers 1.45 2.80",
            [(1, "ganador", "local", None, 1.45), (2, "ganador", "visita", None, 2.8)],
        ),
    ],
)
def test_reconoce(texto, filas):
    leidas, motivos = leer(texto)
    assert leidas == filas, motivos


@pytest.mark.parametrize(
    ("texto", "motivo"),
    [
        ("Jones más de 9.5 puntos 1.85", "más de uno"),
        ("Seth Curry más de 9.5 puntos 1.85", "No reconozco"),
        ("Nikola Jokic más de 25.5 puntos 1.85", "No reconozco"),
        ("Tatum puntos 1.87", "Falta"),
        ("Tatum más de 26.5 puntos", "Falta la cuota"),
        ("Tatum 26.5 puntos 1.87", "más o de menos"),
        ("Tatum más de 26.5 1.87", "Falta el mercado"),
        ("Tatum 26.5 puntos 1.87 1.95", "más o de menos"),
        ("Más de 26.5 puntos 1.87", "No sé a qué"),
        ("Más de 224.5 1.90", "No sé de qué partido"),
        ("Tatum puntos 1er cuarto más de 8.5 1.9", "partido completo"),
        ("Celtics más de 110.5 puntos 1.9", "un solo equipo"),
        ("Hándicap\nCeltics 6.5 1.91", "signo"),
        ("Tatum más de 26.5 puntos 0.5", "no es válida"),
        ("Tatum triple doble 3.50", "no se evalúa"),
    ],
)
def test_no_adivina(texto, motivo):
    filas, motivos = leer(texto)
    assert filas == []
    assert any(motivo in m for m in motivos), motivos


def test_un_desconocido_no_hereda_nada_al_anterior():
    filas, motivos = leer("Jayson Tatum\nPuntos\nNikola Jokic\nMás de 26.5\n1.90")
    assert filas == [] and any("No reconozco" in m for m in motivos)


def test_varios_jugadores_seguidos():
    texto = "Puntos\nJayson Tatum\n26.5\nMás 1.90\nLuka Doncic\n33.5\nMás 1.87"
    assert leer(texto) == ([TATUM, DONCIC_MAS], [])


@pytest.mark.parametrize(
    "texto",
    ["1" * 8000, "+" * 8000, "1." * 4000, "Tatum " * 1300, "a-" * 4000, "más de " * 1100, "1:11 " * 1600,
     ("Celtics " * 60 + "\n") * 20, "p+r+" * 2000, " " * 7999 + "x", "Tatum " + "9" * 7000 + " 1.9"],
)  # fmt: skip
def test_texto_hostil_no_se_cuelga(texto):
    inicio = time.perf_counter()
    interpretar(texto, JUGADORES, EQUIPOS)
    assert time.perf_counter() - inicio < 1.0
