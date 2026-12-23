from datetime import date

import httpx
import polars as pl
import pytest

from motor.datos import catalogo as c

CONJUNTO = c.Conjunto("jugadores", "etiqueta", "archivo_{t}.parquet")


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    monkeypatch.setattr(c, "CRUDOS", tmp_path)
    return tmp_path


def _cliente(contenido: bytes, estado: int = 200) -> httpx.Client:
    cabeceras = {"last-modified": "Tue, 22 Dec 2026 12:31:20 GMT"}
    return httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(estado, content=contenido, headers=cabeceras)))


def _parquet(carpeta, valor: int) -> bytes:
    archivo = carpeta / "x.parquet"
    pl.DataFrame({"a": [valor]}).write_parquet(archivo)
    return archivo.read_bytes()


def test_baja_guarda_y_devuelve_la_fecha(carpeta):
    fecha = c._al_dia(_cliente(_parquet(carpeta, 1)), CONJUNTO, 2027, None)
    assert fecha == "2026-12-22T12:31:20+00:00" and c.leer("jugadores", [2027])["a"].to_list() == [1]
    # La misma fecha no reemplaza el archivo.
    c._al_dia(_cliente(_parquet(carpeta, 2)), CONJUNTO, 2027, fecha)
    assert c.leer("jugadores", [2027])["a"].to_list() == [1]


@pytest.mark.parametrize(("contenido", "estado"), [(b"", 503), (b"no es parquet", 200)])
def test_una_fuente_rota_no_dana_la_copia(carpeta, contenido, estado):
    c._al_dia(_cliente(_parquet(carpeta, 1)), CONJUNTO, 2027, None)
    assert c._al_dia(_cliente(contenido, estado), CONJUNTO, 2027, "antes") == "antes"
    assert c.leer("jugadores", [2027])["a"].to_list() == [1]


def test_sin_copia_se_detiene(carpeta):
    with pytest.raises(RuntimeError):
        c._al_dia(_cliente(b"", 503), CONJUNTO, 2027, None)


def test_la_temporada_cambia_en_septiembre():
    assert [c.temporada_actual(date(2026, m, 1)) for m in (6, 9, 12)] == [2026, 2027, 2027]


def test_el_reporte_para_proyectar_usa_lo_ultimo_y_para_entrenar_corta():
    from datetime import datetime

    from motor.datos.normalizar import reporte_oficial

    dia = date(2026, 12, 20)
    crudo = pl.DataFrame(
        {
            "report_player_name": ["Pérez Jr., Juan"] * 2,
            "current_status": ["Questionable", "Out"],
            "reason": ["x", "x"],
            "report_datetime": [datetime(2026, 12, 19, 18), datetime(2026, 12, 20, 13, 30)],
            "game_date": [dia, dia],
        }
    )
    jugadores = pl.DataFrame({"jugador_id": [7], "nombre": ["Juan Perez"]})
    assert reporte_oficial(crudo, jugadores)["estado"].to_list() == ["dudoso"]
    assert reporte_oficial(crudo, jugadores, con_corte=False)["estado"].to_list() == ["fuera"]


@pytest.mark.parametrize(
    ("original", "esperado"),
    [
        ("Injury/Illness - Right Knee Strain", "Rodilla der.: distensión"),
        ("Injury/Illness - Left ACL Repair / Surgery", "Ligamento cruzado anterior izq.: cirugía"),
        ("Injury/Illness - Low Back Spasms", "Espalda baja: espasmos"),
        ("Hamstring", "Isquiotibial"),
        ("G League - Two-Way", "Liga G (contrato dual)"),
        ("Injury/Illness - Algo Raro", "Algo Raro"),
        (None, None),
    ],
)
def test_motivos_en_espanol(original, esperado):
    from motor.datos.motivos import traducir

    assert traducir(original) == esperado
