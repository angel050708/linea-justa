"""Conexiones a PostgreSQL."""

import os

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def url_base() -> str:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("Falta DATABASE_URL")
    return url


def conectar(url: str | None = None) -> psycopg.Connection:
    return psycopg.connect(url or url_base(), row_factory=dict_row, connect_timeout=10)


def crear_pool(url: str | None = None, tiempo_consulta_ms: int = 8000, solo_lectura: bool = True) -> ConnectionPool:
    opciones = f"-c statement_timeout={tiempo_consulta_ms} -c timezone=UTC"
    if solo_lectura:
        opciones += " -c default_transaction_read_only=on"
    return ConnectionPool(
        url or url_base(),
        kwargs={"row_factory": dict_row, "options": opciones, "connect_timeout": 5},
        min_size=1,
        max_size=6,
        timeout=5,
        check=ConnectionPool.check_connection,
        open=False,
    )
