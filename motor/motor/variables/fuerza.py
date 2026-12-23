"""Fuerza ofensiva y defensiva por equipo, actualizada partido a partido y ajustada por rival."""

from collections import defaultdict

import polars as pl

PASO = 0.055
PASO_RITMO = 0.10
VENTAJA_LOCAL = 1.1  # puntos por 100 posesiones a cada lado
ARRASTRE = 0.65  # parte de la fuerza que pasa a la temporada siguiente


def calcular(equipos: pl.DataFrame, futuros: pl.DataFrame | None = None, paso: float = PASO) -> pl.DataFrame:
    """Fuerza ANTES de cada partido. `futuros` trae partidos por jugar (fecha, local_id, visita_id)."""
    jugados = equipos.filter(pl.col("es_local")).select(
        "partido_id",
        "temporada",
        "fecha",
        pl.col("equipo_id").alias("local_id"),
        pl.col("rival_id").alias("visita_id"),
        "ofensiva",
        "defensiva",
        "ritmo",
    )
    if futuros is not None and futuros.height:
        nuevos = futuros.filter(~pl.col("partido_id").is_in(jugados["partido_id"].implode()))
        jugados = pl.concat(
            [jugados, nuevos.select("partido_id", "temporada", "fecha", "local_id", "visita_id")],
            how="diagonal",
        )
    jugados = jugados.sort("fecha", "partido_id")

    ataque, defensa, ritmo = defaultdict(float), defaultdict(float), defaultdict(float)
    liga_efi, liga_ritmo, temporada = 112.0, 99.0, None
    filas = []
    hoy, resultados = None, []

    def aplicar(p: dict) -> None:
        nonlocal liga_efi, liga_ritmo
        a, b = p["local_id"], p["visita_id"]
        error_a = p["ofensiva"] - (liga_efi + ataque[a] + defensa[b] + VENTAJA_LOCAL)
        error_b = p["defensiva"] - (liga_efi + ataque[b] + defensa[a] - VENTAJA_LOCAL)
        error_r = p["ritmo"] - (liga_ritmo + ritmo[a] + ritmo[b])
        ataque[a] += paso * error_a
        defensa[b] += paso * error_a
        ataque[b] += paso * error_b
        defensa[a] += paso * error_b
        ritmo[a] += PASO_RITMO * error_r / 2
        ritmo[b] += PASO_RITMO * error_r / 2
        liga_efi += 0.004 * (error_a + error_b) / 2
        liga_ritmo += 0.004 * error_r

    for p in jugados.iter_rows(named=True):
        # Los resultados entran al cerrar la fecha: un partido no puede informar a otro del mismo día.
        if p["fecha"] != hoy:
            for r in resultados:
                aplicar(r)
            hoy, resultados = p["fecha"], []
        if temporada is not None and p["temporada"] != temporada:
            for tabla in (ataque, defensa, ritmo):
                for equipo in tabla:
                    tabla[equipo] *= ARRASTRE
        temporada = p["temporada"]
        a, b = p["local_id"], p["visita_id"]
        filas.append(
            (
                p["partido_id"],
                a,
                b,
                ataque[a],
                defensa[a],
                ritmo[a],
                ataque[b],
                defensa[b],
                ritmo[b],
                liga_efi,
                liga_ritmo,
            )
        )
        if p["ofensiva"] is not None:
            resultados.append(p)

    columnas = [
        "partido_id",
        "local_id",
        "visita_id",
        "ata_l",
        "def_l",
        "rit_l",
        "ata_v",
        "def_v",
        "rit_v",
        "liga_efi",
        "liga_ritmo",
    ]
    tabla = pl.DataFrame(filas, schema=columnas, orient="row")
    return (
        tabla.with_columns(
            (pl.col("liga_ritmo") + pl.col("rit_l") + pl.col("rit_v")).alias("ritmo_esperado"),
        )
        .with_columns(
            (pl.col("liga_efi") + pl.col("ata_l") + pl.col("def_v") + VENTAJA_LOCAL).alias("efi_l"),
            (pl.col("liga_efi") + pl.col("ata_v") + pl.col("def_l") - VENTAJA_LOCAL).alias("efi_v"),
        )
        .with_columns(
            ((pl.col("efi_l") - pl.col("efi_v")) * pl.col("ritmo_esperado") / 100).alias("margen_base"),
            ((pl.col("efi_l") + pl.col("efi_v")) * pl.col("ritmo_esperado") / 100).alias("total_base"),
        )
    )


def por_equipo(fuerza: pl.DataFrame) -> pl.DataFrame:
    """La misma tabla con una fila por equipo y partido."""
    comunes = ["partido_id", "ritmo_esperado", "liga_ritmo", "liga_efi", "total_base"]
    local = fuerza.select(
        *comunes,
        pl.col("local_id").alias("equipo_id"),
        pl.col("efi_l").alias("efi_propia"),
        pl.col("def_v").alias("def_rival"),
        pl.col("margen_base").alias("margen_eq"),
    )
    visita = fuerza.select(
        *comunes,
        pl.col("visita_id").alias("equipo_id"),
        pl.col("efi_v").alias("efi_propia"),
        pl.col("def_l").alias("def_rival"),
        (-pl.col("margen_base")).alias("margen_eq"),
    )
    return pl.concat([local, visita]).with_columns(
        (pl.col("ritmo_esperado") / pl.col("liga_ritmo")).alias("ritmo_rel"),
        (pl.col("efi_propia") / pl.col("liga_efi")).alias("efi_rel"),
        pl.col("margen_eq").abs().alias("paliza"),
    )
