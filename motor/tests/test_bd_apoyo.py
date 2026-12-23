"""Base de datos desechable con datos de ejemplo, compartida por las pruebas de bd, api y mercado."""

import atexit
import os
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from functools import cache
from zoneinfo import ZoneInfo

import psycopg
import pytest
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.types.json import Jsonb

from motor.bd.conexion import conectar
from motor.bd.migrar import ROL_API, ROL_CUENTAS, crear_rol_api, crear_rol_cuentas, migrar
from motor.cuentas import sesiones

CLAVE_ROL = "solo-pruebas"
HOY = datetime.now(ZoneInfo("America/New_York")).date()
AHORA = datetime.now(UTC).replace(microsecond=0)


_PLANTILLA = f"plantilla_{uuid.uuid4().hex[:10]}"


@cache
def _plantilla() -> str:
    """Migrar tarda; clonar no. Se migra una vez por sesión."""
    principal = os.environ["DATABASE_URL"]
    with psycopg.connect(principal, autocommit=True) as con:
        con.execute(f"create database {_PLANTILLA}")
    with conectar(make_conninfo(principal, dbname=_PLANTILLA)) as con:
        migrar(con)
    atexit.register(_borrar, _PLANTILLA)
    return _PLANTILLA


def _borrar(nombre: str) -> None:
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as con:
        con.execute(f"drop database if exists {nombre} with (force)")


def base_migrada():
    return base_desechable(_plantilla())


@contextmanager
def base_desechable(plantilla: str = "template1"):
    """URL de una base nueva: vacía, o copia de `plantilla`."""
    principal = os.environ["DATABASE_URL"]
    nombre = f"prueba_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(principal, autocommit=True) as con:
        con.execute(f"create database {nombre} template {plantilla}")
    try:
        yield make_conninfo(principal, dbname=nombre)
    finally:
        with psycopg.connect(principal, autocommit=True) as con:
            con.execute(f"drop database {nombre} with (force)")


def url_api(url: str) -> str:
    return make_conninfo(**{**conninfo_to_dict(url), "user": ROL_API, "password": CLAVE_ROL})


def url_cuentas(url: str) -> str:
    return make_conninfo(**{**conninfo_to_dict(url), "user": ROL_CUENTAS, "password": CLAVE_ROL})


def abrir_sesion(url: str, usuario: str, *, rol: str = "persona", dias_pro: int = 0, clave_hash: str = "x") -> dict[str, str]:
    """Crea la cuenta si falta y devuelve la cabecera de su sesión."""
    with conectar(url) as con:
        fila = con.execute("select id from usuarios where usuario = %s", (usuario,)).fetchone() or insertar(
            con, "usuarios", usuario=usuario, nombre=usuario.title(), clave_hash=clave_hash, rol=rol
        )
        if dias_pro:
            insertar(con, "suscripciones", usuario_id=fila["id"], origen="manual", hasta=AHORA + timedelta(days=dias_pro))
        return {"X-Sesion": sesiones.crear(con, fila["id"])[0]}


@contextmanager
def base_sembrada():
    with base_desechable() as url:
        with conectar(url) as con:
            migrar(con)
            crear_rol_api(con, CLAVE_ROL)
            crear_rol_cuentas(con, CLAVE_ROL)
            sembrar(con)
        yield url


@pytest.fixture(scope="module")
def bd():
    with base_sembrada() as url:
        yield url


def insertar(con, tabla: str, **campos) -> dict:
    columnas = ", ".join(campos)
    marcas = ", ".join(["%s"] * len(campos))
    return con.execute(
        f"insert into {tabla} ({columnas}) values ({marcas}) returning *",  # noqa: S608
        list(campos.values()),
    ).fetchone()


def sembrar(con) -> None:
    for id_, abrev, nombre, ciudad in (
        (1, "BOS", "Celtics", "Boston"),
        (2, "LAC", "Clippers", "LA"),
        (3, "POR", "Trail Blazers", "Portland"),
    ):
        insertar(con, "equipos", id=id_, abrev=abrev, nombre=nombre, ciudad=ciudad, color="#000000", color_alt="#ffffff")
    for id_, nombre, posicion, equipo, dorsal, busqueda in (
        (10, "Jayson Tatum", "F", 1, "0", "jayson tatum"),
        (11, "Jaylen Brown", "G", 1, "7", "jaylen brown"),
        (20, "Derrick Jones Jr.", "F", 2, "00", "derrick jones jr"),
        (21, "Ivica Zubac", "C", 2, None, "ivica zubac"),
    ):
        insertar(con, "jugadores", id=id_, nombre=nombre, posicion=posicion, equipo_id=equipo, dorsal=dorsal, nombre_busqueda=busqueda)
    for id_, dias, estado, marcador in ((100, 1, "programado", (None, None)), (99, -2, "final", (110, 101))):
        insertar(
            con,
            "partidos",
            id=id_,
            temporada=2027,
            fecha=HOY + timedelta(days=dias),
            inicio=AHORA + timedelta(days=dias),
            local_id=1,
            visita_id=2,
            estado=estado,
            marcador_local=marcador[0],
            marcador_visita=marcador[1],
        )
    _sembrar_historia(con)
    _sembrar_modelo(con)
    _sembrar_mercado_y_picks(con)


def _sembrar_historia(con) -> None:
    for partido, dias, pts, local in ((99, -2, 30, True), (98, -5, 20, False)):
        insertar(
            con,
            "jugador_partidos",
            jugador_id=10,
            partido_id=partido,
            temporada=2027,
            fecha=HOY + timedelta(days=dias),
            equipo_id=1,
            rival_id=2,
            es_local=local,
            titular=True,
            min=36,
            pts=pts,
            reb=8,
            ast=4,
            fg3=3,
            stl=1,
            blk=1,
            tov=2,
            fga=20,
            fta=5,
            uso=0.3,
        )
    insertar(con, "lesiones", jugador_id=11, estado="fuera", motivo="Rodilla", fuente="prueba", actualizado=AHORA)


def _sembrar_modelo(con) -> None:
    metrica = {
        "estadistica": "pts",
        "muestras": 100,
        "mae": 4.0,
        "maeTemporada": 5.0,
        "maeUltimos10": 4.8,
        "maeMultiplicativo": 5.1,
        "logLoss": 0.66,
        "logLossBase": 0.69,
        "errorCalibracion": 0.02,
    }
    insertar(
        con,
        "modelos",
        version="v1",
        entrenado_en=AHORA,
        datos_hasta=HOY,
        activo=True,
        metricas=Jsonb({"temporadas": ["2026"], "porEstadistica": [metrica], "calibracion": [], "partido": None}),
    )
    con.execute(
        "insert into corridas (tipo, fin, estado, version_modelo, fuentes) values ('diaria', now(), 'ok', 'v1', %s)",
        (Jsonb([{"nombre": "jugadores", "actualizada": "2026-12-22T12:30:00Z"}]),),
    )
    corrida = con.execute("select id from corridas").fetchone()["id"]
    insertar(
        con,
        "proyecciones_partido",
        partido_id=100,
        corrida_id=corrida,
        puntos_local=115,
        puntos_visita=108,
        margen=7,
        total=223,
        sigma_margen=12,
        sigma_total=18,
        prob_local=0.72,
        ritmo=99,
        descanso_local=1,
        descanso_visita=2,
    )
    insertar(
        con,
        "proyecciones",
        partido_id=100,
        jugador_id=10,
        estadistica="pts",
        corrida_id=corrida,
        equipo_id=1,
        rival_id=2,
        es_local=True,
        media=27.5,
        minutos=36,
        prob_jugar=1,
        estado_jugador="disponible",
        pmf=[0.25, 0.75],
        linea_referencia=26.5,
        prob_mas=0.55,
        promedio_temporada=25,
        promedio_10=25,
        factores=Jsonb([{"clave": "rival", "efecto": 1.05, "texto": "Defensa floja"}]),
    )
    insertar(
        con,
        "perfiles_equipo",
        equipo_id=1,
        victorias=20,
        derrotas=8,
        ofensiva=118,
        defensiva=110,
        ritmo=99,
        puesto_ofensiva=3,
        puesto_defensiva=5,
        ultimos=["G", "P"],
    )
    insertar(
        con,
        "defensa_posicion",
        ventana="temporada",
        equipo_id=1,
        posicion="todas",
        estadistica="pts",
        concede=110,
        indice=0.97,
        puesto=20,
    )


def _sembrar_mercado_y_picks(con) -> None:
    for casa, mercado, lado, linea, cuota in (
        ("a", "ganador", "local", None, 1.4),
        ("a", "ganador", "visita", None, 3.0),
        ("a", "handicap", "local", -6.5, 1.9),
        ("a", "total", "mas", 224.5, 1.9),
    ):
        insertar(
            con,
            "cuotas",
            partido_id=100,
            mercado=mercado,
            lado=lado,
            linea=linea,
            casa=casa,
            cuota=cuota,
            capturada=AHORA,
        )
    corrida = con.execute("select id from corridas").fetchone()["id"]

    def pick(partido, dias, linea, tipo, **campos):
        return insertar(
            con,
            "picks",
            corrida_id=corrida,
            fecha=HOY + timedelta(days=dias),
            partido_id=partido,
            jugador_id=10,
            equipo_id=1,
            mercado="pts",
            lado="mas",
            linea=linea,
            tipo=tipo,
            prob_modelo=0.6,
            prob_final=0.6,
            cuota_justa=1.67,
            cuota_minima=1.72,
            confianza=2,
            razones=["Forma"],
            **campos,
        )["id"]

    vigente = pick(100, 1, 26.5, "valor", cuota=2.0, casa="a", ev=0.2, fraccion_banca=0.02)
    pick(100, 1, 30.5, "referencia", vigente=False)
    pick(99, -2, 25.5, "valor", cuota=2.1, casa="a", resultado="gana", valor_real=30, clv=0.04)
    pick(99, -2, 32.5, "referencia", resultado="pierde", valor_real=30, vigente=False)
    for es_vigente, nombre in ((True, "Seguro"), (False, "Retirado")):
        parlay = insertar(
            con,
            "parlays",
            corrida_id=corrida,
            fecha=HOY + timedelta(days=1),
            perfil="conservador",
            nombre=nombre,
            prob_conjunta=0.6,
            prob_independiente=0.6,
            cuota_justa=1.67,
            cuota_minima=1.72,
            vigente=es_vigente,
        )
        insertar(con, "parlay_patas", parlay_id=parlay["id"], orden=1, pick_id=vigente)


def sembrar_precios(con) -> None:
    """Precios vigentes del partido 100. No va en `sembrar`: otras pruebas parten sin precios."""
    for casa, jugador, mercado, lado, linea, cuota in (
        ("a", None, "ganador", "local", None, 1.4),
        ("a", None, "ganador", "visita", None, 3.0),
        ("a", None, "handicap", "local", -6.5, 1.9),
        ("a", None, "handicap", "visita", 6.5, 1.92),
        ("a", None, "handicap", "local", -10.5, 2.9),
        ("a", None, "handicap", "visita", 10.5, 1.35),
        ("a", None, "total", "mas", 224.5, 1.9),
        ("a", None, "total", "menos", 224.5, 1.9),
        ("a", None, "total", "mas", 230.5, 2.6),
        ("a", None, "total", "menos", 230.5, 1.45),
        ("kalshi", 10, "pts", "mas", 26.5, 1.95),
        ("draftkings", 10, "pts", "mas", 26.5, 2.05),
        ("bet_uno", 10, "pts", "mas", 26.5, 1.8),
        ("kalshi", 20, "reb", "menos", 5.5, 1.7),
    ):
        insertar(
            con, "cuotas_vigentes", partido_id=100, jugador_id=jugador, mercado=mercado, lado=lado, linea=linea,
            casa=casa, cuota=cuota, apertura=cuota, disponible=500 if casa == "kalshi" else None, vista=AHORA,
        )  # fmt: skip
    for jugador, equipo, mercado, lado, linea, prob, mejor, casa, ev in (
        (10, 1, "pts", "mas", 26.5, 0.55, 2.05, "draftkings", 0.1275),
        (20, 2, "reb", "menos", 5.5, 0.62, 1.7, "kalshi", 0.054),
        (None, 1, "ganador", "local", None, 0.7, 1.4, "a", -0.02),
    ):
        insertar(
            con, "lineas_mercado", partido_id=100, jugador_id=jugador, equipo_id=equipo, fecha=HOY + timedelta(days=1),
            mercado=mercado, lado=lado, linea=linea, prob_modelo=prob, prob_mercado=prob, prob_final=prob,
            mejor_cuota=mejor, mejor_casa=casa, cuota_minima=1.05 / prob, ev=ev, fraccion_banca=0.01, movimiento=0.02,
        )  # fmt: skip
    insertar(con, "capturas", momento=AHORA, casa="kalshi", jugadas=10, cambios=2)
    insertar(con, "capturas", momento=AHORA + timedelta(hours=1), casa="polymarket", jugadas=0, cambios=0, error="x")
