"""Datos sintéticos pequeños: lo que importa es que nada mire el futuro ni el propio partido."""

from datetime import date, datetime, timedelta

import numpy as np
import polars as pl
import pytest

from motor.config import BASE
from motor.datos.normalizar import clave_nombre, equipos_partido
from motor.variables import construir as c


def _liga(partidos: int = 40, semilla: int = 1) -> pl.DataFrame:
    azar = np.random.default_rng(semilla)
    filas = []
    for n in range(partidos):
        dia = date(2025, 11, 1) + timedelta(days=2 * n)
        for local, visita, pid in ((1, 2, 2 * n), (3, 4, 2 * n + 1)):
            if n % 2:
                local, visita = visita, local
            for equipo, rival in ((local, visita), (visita, local)):
                for j in range(9):
                    filas.append(
                        {
                            "partido_id": pid,
                            "temporada": 2025 if n < 16 else 2026,
                            "playoffs": False,
                            "fecha": dia,
                            "inicio": datetime(dia.year, dia.month, dia.day, 19),
                            "jugador_id": equipo * 100 + j,
                            "nombre": f"J{equipo}{j}",
                            "posicion": "GFC"[j % 3],
                            "equipo_id": equipo,
                            "rival_id": rival,
                            "es_local": equipo == local,
                            "titular": j < 5,
                            "jugo": True,
                            "min": 26.7,
                            **{s: float(azar.poisson(4)) for s in (*BASE, "fga", "fta", "fg3a", "oreb", "pf")},
                        }
                    )
    return pl.DataFrame(filas)


SIN_ESTADOS = pl.DataFrame(schema={"fecha": pl.Date, "jugador_id": pl.Int64, "estado": pl.String})
VARIABLES = sorted(
    {*c.VARIABLES_MINUTOS, *(v for s in BASE for v in c.variables_de(s))} - {"min_proy", "min_rel", *(f"base_{s}" for s in BASE)}
)


def _construir(j, **kw):
    return c.construir(j, equipos_partido(j), kw.pop("estados", SIN_ESTADOS), **kw)


def test_el_propio_partido_y_los_posteriores_no_cambian_las_variables():
    original = _liga()
    corte = original["fecha"].unique().sort()[30]
    alterado = original.with_columns(
        *(
            pl.when(pl.col("fecha") >= corte).then(pl.col(s) * 3 + 1).otherwise(pl.col(s)).alias(s)
            for s in (*BASE, "fga", "fta", "fg3a", "oreb", "pf")
        )
    )
    a, b = (
        _construir(x)[0].filter(pl.col("fecha") <= corte).select("partido_id", "jugador_id", *VARIABLES)
        for x in (original, alterado)
    )
    assert a.equals(b)


def test_un_partido_futuro_recibe_las_mismas_variables_que_al_jugarse():
    todo = _liga()
    ultimo = todo["partido_id"].max()
    antes = todo.filter(pl.col("partido_id") < ultimo)
    f = todo.filter((pl.col("partido_id") == ultimo) & pl.col("es_local")).row(0, named=True)
    futuro = pl.DataFrame(
        [
            {k: f[k] for k in ("partido_id", "temporada", "playoffs", "fecha", "inicio")}
            | {"local_id": f["equipo_id"], "visita_id": f["rival_id"]}
        ]
    )
    jugado, proyectado = (
        x[0].filter(pl.col("partido_id") == ultimo).sort("jugador_id").select("jugador_id", *VARIABLES)
        for x in (_construir(todo), _construir(antes, futuros=futuro))
    )
    assert jugado.height == proyectado.height == 18
    np.testing.assert_allclose(jugado.to_numpy().astype(float), proyectado.to_numpy().astype(float), rtol=1e-6)


def test_una_baja_nueva_libera_minutos_solo_para_sus_companeros():
    j = _liga()
    dia = j["fecha"].max()
    estados = pl.DataFrame({"fecha": [dia], "jugador_id": [100], "estado": ["fuera"]})
    filas = _construir(j, estados=estados)[0].filter(pl.col("fecha") == dia)
    companero = filas.filter(pl.col("jugador_id") == 103)["libre_min"][0]
    rival = filas.filter(pl.col("jugador_id") == 200)["libre_min"][0]
    el_mismo = filas.filter(pl.col("jugador_id") == 100)["libre_min"][0]
    assert companero == pytest.approx(26.7, abs=0.1)
    assert rival == 0 and el_mismo == pytest.approx(0)


@pytest.mark.parametrize(
    ("a", "b"),
    [
        ("Dončić, Luka", "Luka Doncic"),
        ("Jackson Jr., Jaren", "Jaren Jackson Jr."),
        ("Gilgeous-Alexander, Shai", "Shai Gilgeous Alexander"),
        ("O'Neale, Royce", "Royce ONeale"),
    ],
)
def test_clave_nombre(a, b):
    assert clave_nombre(a) == clave_nombre(b)


def _futuro(pid, dia, local=1, visita=2):
    return {
        "partido_id": pid,
        "temporada": 2026,
        "playoffs": False,
        "fecha": dia,
        "inicio": datetime(dia.year, dia.month, dia.day, 19),
        "local_id": local,
        "visita_id": visita,
    }


def test_dos_partidos_seguidos_por_jugar_miran_los_mismos_ultimos():
    j = _liga()
    dia = j["fecha"].max() + timedelta(days=2)
    futuros = pl.DataFrame([_futuro(900, dia), _futuro(901, dia + timedelta(days=1))])
    filas = _construir(j, futuros=futuros)[0].filter(pl.col("partido_id") >= 900).sort("partido_id", "jugador_id")
    hoy, manana = (filas.filter(pl.col("partido_id") == p) for p in (900, 901))
    iguales = ["presencia", "perdidos", "min_5", "titular_5", "pts_10", "min_10", "riv_pts", "riv_t_pts", "tasa_pts"]
    assert hoy.select(iguales).equals(manana.select(iguales)) and hoy["presencia"].to_list() == [1.0] * 18
    assert set(hoy["descanso"]) == {2} and set(manana["descanso"]) == {1}


def test_un_traspasado_no_se_proyecta_con_su_equipo_anterior():
    j = _liga()
    dia = j["fecha"].max() + timedelta(days=2)
    plantel = j.select("jugador_id", "equipo_id").unique().filter(pl.col("jugador_id") != 100)
    filas = _construir(j, futuros=pl.DataFrame([_futuro(900, dia)]), plantel=plantel)[0]
    ids = filas.filter(pl.col("partido_id") == 900)["jugador_id"].to_list()
    assert 100 not in ids and len(ids) == 17
