"""Aplica los *.sql de esta carpeta, en orden y una sola vez. Uso: python -m motor.bd.migrar"""

import logging
import os
from pathlib import Path

import psycopg
from psycopg import sql

from motor.bd.conexion import conectar

CARPETA = Path(__file__).parent
ROL_API = "linea_api"
ROL_CUENTAS = "linea_cuentas"
TABLAS_CUENTAS = (
    "usuarios", "sesiones", "invitaciones", "suscripciones", "uso_diario", "intentos_entrada", "boletas", "boleta_jugadas",
)  # fmt: skip
log = logging.getLogger(__name__)


def migrar(con: psycopg.Connection, carpeta: Path = CARPETA) -> list[str]:
    """Devuelve los archivos aplicados en esta llamada."""
    nuevas = []
    with con.transaction():
        con.execute("select pg_advisory_xact_lock(hashtext('linea-justa-migrar'))")
        con.execute("create table if not exists migraciones (nombre text primary key, aplicada timestamptz not null default now())")
        filas = con.execute("select nombre from migraciones").fetchall()
        aplicadas = {fila["nombre"] for fila in filas}
        for archivo in sorted(carpeta.glob("*.sql")):
            if archivo.name in aplicadas:
                continue
            con.execute(archivo.read_text(encoding="utf-8"))
            con.execute("insert into migraciones (nombre) values (%s)", (archivo.name,))
            nuevas.append(archivo.name)
    return nuevas


def _crear_rol(con: psycopg.Connection, nombre: str, clave: str, ordenes: tuple[str, ...]) -> None:
    rol, base = sql.Identifier(nombre), sql.Identifier(con.info.dbname)
    cuentas = sql.SQL(", ").join(map(sql.Identifier, TABLAS_CUENTAS))
    with con.transaction():
        con.execute("select pg_advisory_xact_lock(hashtext('linea-justa-migrar'))")
        if not con.execute("select 1 from pg_roles where rolname = %s", (nombre,)).fetchone():
            con.execute(sql.SQL("create role {} login").format(rol))
        # La clave viaja ya cifrada: nunca aparece en los registros del servidor.
        cifrada = con.pgconn.encrypt_password(clave.encode(), nombre.encode(), b"scram-sha-256")
        con.execute(sql.SQL("alter role {} login password {}").format(rol, sql.Literal(cifrada.decode())))
        for orden in (*_COMUNES, *ordenes):
            con.execute(sql.SQL(orden).format(base=base, rol=rol, cuentas=cuentas))


_COMUNES = (
    "revoke create on schema public from public",
    "revoke temporary on database {base} from public",
    "grant connect on database {base} to {rol}",
    "grant usage on schema public to {rol}",
    "grant select on all tables in schema public to {rol}",
    "alter default privileges in schema public grant select on tables to {rol}",
    "alter role {rol} set statement_timeout = '10s'",
)


def crear_rol_api(con: psycopg.Connection, clave: str) -> None:
    """Rol de las consultas: solo lee, y nada de las cuentas."""
    _crear_rol(con, ROL_API, clave, (
        "revoke all on table {cuentas} from {rol}",
        "alter role {rol} set default_transaction_read_only = on",
    ))  # fmt: skip


def crear_rol_cuentas(con: psycopg.Connection, clave: str) -> None:
    """Rol de cuentas y boletas: escribe solo en sus tablas."""
    _crear_rol(con, ROL_CUENTAS, clave, ("grant insert, update, delete on table {cuentas} to {rol}",))


def crear_dueno(con: psycopg.Connection, clave_hash: str) -> bool:
    """La contraseña única de antes pasa a ser la del dueño. Solo si todavía no hay ninguno."""
    with con.transaction():
        con.execute("select pg_advisory_xact_lock(hashtext('linea-justa-migrar'))")
        fila = con.execute(
            "insert into usuarios (usuario, nombre, clave_hash, rol) select 'angel', 'Angel', %s, 'dueno'"
            " where not exists(select 1 from usuarios where rol = 'dueno') on conflict do nothing returning id",
            (clave_hash,),
        ).fetchone()
    return fila is not None


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    with conectar() as con:
        nuevas = migrar(con)
        if clave := os.environ.get("API_DB_PASSWORD"):
            crear_rol_api(con, clave)
        if clave := os.environ.get("CUENTAS_DB_PASSWORD"):
            crear_rol_cuentas(con, clave)
        if (clave_hash := os.environ.get("ACCESO_HASH")) and crear_dueno(con, clave_hash):
            log.info("cuenta del dueño creada")
    log.info("migraciones aplicadas: %s", ", ".join(nuevas) or "ninguna")


if __name__ == "__main__":
    main()
