"""Del dato al contrato sin simular nada: entrena en pequeño, publica y recalcula un partido."""

from datetime import timedelta

import polars as pl
import pytest
from test_variables import _futuro, _liga

from motor.api.esquemas import RespuestaEscenario
from motor.datos.normalizar import equipos_partido
from motor.modelos import almacen, correlacion, escenario
from motor.modelos.jugador import ModeloJugador
from motor.modelos.partido import ModeloPartido, variables
from motor.modelos.validacion import residuos
from motor.variables import construir, plantilla

PARTIDO = 900


@pytest.fixture(scope="module")
def mundo(tmp_path_factory):
    carpeta = tmp_path_factory.mktemp("datos")
    with pytest.MonkeyPatch.context() as parche:
        parche.setattr(almacen, "MODELOS", carpeta / "modelos")
        parche.setattr(escenario, "CARPETA", carpeta / "escenario")
        parche.setattr(escenario, "version_activa", lambda _: "20261222-000000")
        escenario._paquete.cache_clear()
        _publicar()
        yield
        escenario._paquete.cache_clear()


def _con_bajas(j: pl.DataFrame) -> pl.DataFrame:
    """Sin bajas en el histórico, el modelo no podría aprender qué pasa cuando falta alguien."""
    return (
        j.select("fecha", "jugador_id")
        .unique()
        .sort("fecha", "jugador_id")
        .gather_every(7)
        .with_columns(pl.lit("fuera").alias("estado"))
    )


def _publicar() -> None:
    j = _liga(60)
    e = equipos_partido(j)
    futuros = pl.DataFrame([_futuro(PARTIDO, j["fecha"].max() + timedelta(days=2))])
    filas, fuerza, panel = construir.construir(j, e, _con_bajas(j), futuros)
    jugados = filas.filter(pl.col("min").is_not_null())
    modelo = ModeloJugador.entrenar(jugados)
    modelo.calibrar(modelo.proyectar(jugados.filter(pl.col("juegos_total") >= 5)))
    reales = e.filter("es_local").select(
        "partido_id", "temporada", "playoffs", "fecha", pl.col("equipo_id").alias("local_id"),
        pl.col("rival_id").alias("visita_id"), (pl.col("pts") - pl.col("pts_rival")).alias("margen"),
        (pl.col("pts") + pl.col("pts_rival")).alias("total"),
    )  # fmt: skip
    columnas = ["partido_id", "temporada", "playoffs", "fecha", "local_id", "visita_id"]
    tabla = variables(fuerza, panel, pl.concat([reales.select(columnas), futuros.select(columnas)]))
    partido = ModeloPartido.entrenar(tabla.join(reales.select("partido_id", "margen", "total"), on="partido_id"))
    z = residuos(modelo, modelo.proyectar(jugados.filter(pl.col("juegos_total") >= 5))).with_columns(
        pl.lit(0.1).alias("z_margen"), (pl.col("z_pts") * 0.1).alias("z_total")
    )
    paquete = almacen.Paquete("20261222-000000", modelo, partido, correlacion.medir(z), plantilla.PROB_JUGAR)
    almacen.guardar(paquete)
    uno = pl.col("partido_id") == PARTIDO
    escenario.guardar(7, filas=filas.filter(uno), panel=panel.filter(uno), fuerza=fuerza.filter(uno), partidos=tabla.filter(uno))


def _recalcular(fuera=(), juegan=()):
    return RespuestaEscenario.model_validate(escenario.recalcular(None, PARTIDO, list(fuera), list(juegan)))


def test_cumple_el_contrato_y_saca_al_ausente(mundo):
    base, sin = _recalcular(), _recalcular(fuera=[100])
    ids = lambda r: {p.jugador.id for p in r.proyecciones}  # noqa: E731
    assert len(ids(base)) == 18 and ids(base) - ids(sin) == {100}
    assert all(abs(sum(p.pmf) - 1) < 1e-3 for p in base.proyecciones)
    assert sin.proyeccion.margen != base.proyeccion.margen


def test_devolver_al_ausente_deja_todo_como_estaba(mundo):
    base, vuelve = _recalcular(), _recalcular(juegan=[100])
    assert [p.media for p in base.proyecciones] == pytest.approx([p.media for p in vuelve.proyecciones])


@pytest.mark.parametrize(("fuera", "juegan"), [([100], [100]), ([999], []), ([], [300])])
def test_rechaza_peticiones_sin_sentido(mundo, fuera, juegan):
    with pytest.raises(ValueError):
        escenario.recalcular(None, PARTIDO, fuera, juegan)


def test_un_partido_que_no_esta(mundo):
    with pytest.raises(LookupError):
        escenario.recalcular(None, 1, [], [])
