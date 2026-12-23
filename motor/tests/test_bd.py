import psycopg
import pytest
from test_bd_apoyo import base_desechable, bd, url_api  # noqa: F401

from motor.bd.conexion import conectar, crear_pool
from motor.bd.migrar import crear_rol_api, migrar


def test_migrar_es_idempotente():
    with base_desechable() as url, conectar(url) as con:
        assert "001_inicial.sql" in migrar(con)
        assert migrar(con) == []
        crear_rol_api(con, "una")
        crear_rol_api(con, "solo-pruebas")


@pytest.mark.parametrize(
    "orden",
    [
        "insert into equipos values (9, 'X', 'X', 'X', 'X', 'X')",
        "update picks set resultado = 'gana'",
        "delete from picks",
        "create table otra (x int)",
        "create temp table otra (x int)",
    ],
)
def test_el_rol_de_la_api_no_escribe(bd, orden):  # noqa: F811
    with psycopg.connect(url_api(bd), autocommit=True) as con:
        # Aunque la sesión pida escribir, no tiene permiso.
        con.execute("set default_transaction_read_only = off")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            con.execute(orden)


def test_el_pool_lee_en_solo_lectura(bd):  # noqa: F811
    pool = crear_pool(url_api(bd))
    with pool, pool.connection() as con:
        assert con.execute("select count(*) as n from equipos").fetchone()["n"] == 3
        assert con.execute("show transaction_read_only").fetchone()["transaction_read_only"] == "on"
