"""Escritura en PostgreSQL de lo que muestra la web."""

import json
import re

import polars as pl

from motor.config import BASE
from motor.mercado.nombres import normalizar

POSICIONES = {"PG": "G", "SG": "G", "G": "G", "SF": "F", "PF": "F", "F": "F", "C": "C"}
DEFENSA = ("pts", "reb", "ast", "fg3", "stl", "blk")


def _muchos(con, consulta: str, filas: list[tuple]) -> None:
    with con.cursor() as cursor:
        cursor.executemany(consulta, filas)


def _copiar(con, tabla: str, columnas: list[str], filas) -> None:
    with con.cursor().copy(f"copy {tabla} ({', '.join(columnas)}) from stdin") as copia:
        for f in filas:
            copia.write_row(f)


def equipos(con, crudo: pl.DataFrame) -> None:
    base = (
        crudo.filter(pl.col("team_id").is_between(1, 30))
        .group_by("team_id")
        .agg(pl.last("team_abbreviation", "team_name", "team_location", "team_color", "team_alternate_color"))
    )
    _muchos(
        con,
        "insert into equipos (id, abrev, nombre, ciudad, color, color_alt) values (%s,%s,%s,%s,%s,%s)"
        " on conflict (id) do update set abrev = excluded.abrev, nombre = excluded.nombre,"
        " ciudad = excluded.ciudad, color = excluded.color, color_alt = excluded.color_alt",
        [(i, a, n, c, f"#{x or '333333'}", f"#{y or 'cccccc'}") for i, a, n, c, x, y in base.iter_rows()],
    )


def _dorsal(crudo: str | None) -> str | None:
    """Un dato raro de la fuente no debe tumbar la corrida: sin dorsal, la web muestra la sigla."""
    return crudo if crudo and re.fullmatch(r"[0-9]{1,2}", crudo) else None


def jugadores(con, plantillas: pl.DataFrame, historico: pl.DataFrame) -> None:
    vistos = historico.sort("fecha").group_by("jugador_id").agg(pl.last("nombre", "posicion", "equipo_id"))
    filas = {i: (i, n, p, e, normalizar(n), None) for i, n, p, e in vistos.iter_rows()}
    for f in plantillas.filter(pl.col("team_id").is_between(1, 30)).iter_rows(named=True):
        i = int(f["athlete_id"])
        puesto = filas[i][2] if i in filas else POSICIONES.get(f["position_abbreviation"], "F")
        filas[i] = (i, f["display_name"], puesto, f["team_id"], normalizar(f["display_name"]), _dorsal(f["jersey"]))
    _muchos(
        con,
        "insert into jugadores (id, nombre, posicion, equipo_id, nombre_busqueda, dorsal) values (%s,%s,%s,%s,%s,%s)"
        " on conflict (id) do update set nombre = excluded.nombre, posicion = excluded.posicion,"
        " equipo_id = excluded.equipo_id, nombre_busqueda = excluded.nombre_busqueda, dorsal = excluded.dorsal",
        list(filas.values()),
    )


def partidos(con, calendario: pl.DataFrame) -> None:
    columnas = ["partido_id", "temporada", "fecha", "inicio", "local_id", "visita_id", "estado"]
    final = pl.col("estado") == "final"
    filas = calendario.select(*columnas, *(pl.when(final).then(pl.col(c)) for c in ("marcador_local", "marcador_visita"))).rows()
    _muchos(
        con,
        "insert into partidos (id, temporada, fecha, inicio, local_id, visita_id, estado, marcador_local,"
        " marcador_visita) values (%s,%s,%s,%s,%s,%s,%s,%s,%s) on conflict (id) do update set"
        " fecha = excluded.fecha, inicio = excluded.inicio, estado = excluded.estado,"
        " marcador_local = excluded.marcador_local, marcador_visita = excluded.marcador_visita",
        filas,
    )


def bitacora(con, historico: pl.DataFrame, equipos_partido: pl.DataFrame) -> None:
    """Partidos de las dos últimas temporadas, con el porcentaje de uso de cada jugador."""
    actual = historico["temporada"].max()
    gasto = pl.col("fga") + 0.44 * pl.col("fta") + pl.col("tov")
    equipo = equipos_partido.select("partido_id", "equipo_id", gasto.alias("gasto_eq"), pl.col("min").alias("min_eq"))
    enteras = [*BASE, "fga", "fta"]
    filas = (
        historico.filter(pl.col("jugo") & (pl.col("temporada") >= actual - 1))
        .join(equipo, on=["partido_id", "equipo_id"], how="left")
        .with_columns((gasto * pl.col("min_eq") / 5 / (pl.col("min") * pl.col("gasto_eq"))).alias("uso"))
        .select(
            "jugador_id",
            "partido_id",
            "temporada",
            "fecha",
            "equipo_id",
            "rival_id",
            "es_local",
            "titular",
            "min",
            *(pl.col(c).cast(pl.Int32) for c in enteras),
            "uso",
        )
    )
    con.execute("delete from jugador_partidos")
    _copiar(con, "jugador_partidos", filas.columns, filas.iter_rows())


def perfiles(con, equipos_partido: pl.DataFrame) -> None:
    actual = equipos_partido.filter((pl.col("temporada") == pl.col("temporada").max()) & ~pl.col("playoffs")).sort(
        "fecha", "partido_id"
    )
    gana = pl.col("pts") > pl.col("pts_rival")
    t = (
        actual.group_by("equipo_id")
        .agg(
            gana.sum().alias("g"),
            (~gana).sum().alias("p"),
            (100 * pl.sum("pts") / pl.sum("posesiones")).alias("ofe"),
            (100 * pl.sum("pts_rival") / pl.sum("posesiones")).alias("dfe"),
            pl.mean("ritmo"),
            pl.when(gana).then(pl.lit("G")).otherwise(pl.lit("P")).tail(10).alias("ultimos"),
        )
        .with_columns(
            pl.col("ofe").rank("min", descending=True).cast(pl.Int32).alias("po"),
            pl.col("dfe").rank("min").cast(pl.Int32).alias("pd"),
        )
    )
    con.execute("delete from perfiles_equipo")
    _copiar(
        con,
        "perfiles_equipo",
        [
            "equipo_id",
            "victorias",
            "derrotas",
            "ofensiva",
            "defensiva",
            "ritmo",
            "puesto_ofensiva",
            "puesto_defensiva",
            "ultimos",
        ],
        t.select("equipo_id", "g", "p", "ofe", "dfe", "ritmo", "po", "pd", "ultimos").iter_rows(),
    )


def defensas(con, historico: pl.DataFrame) -> None:
    """Lo que concede cada equipo por partido a cada posición, en la temporada y en sus últimos 15."""
    actual = historico.filter((pl.col("temporada") == pl.col("temporada").max()) & pl.col("jugo"))
    por_puesto = actual.group_by("partido_id", "fecha", "rival_id", "posicion").agg(pl.sum(*DEFENSA))
    todas = actual.group_by("partido_id", "fecha", "rival_id").agg(pl.lit("todas").first().alias("posicion"), pl.sum(*DEFENSA))
    juntas = pl.concat([por_puesto, todas.select(por_puesto.columns)]).sort("fecha", "partido_id")
    con.execute("delete from defensa_posicion")
    for ventana, n in (("temporada", 200), ("15", 15)):
        t = (
            juntas.group_by("rival_id", "posicion")
            .agg(*(pl.col(c).tail(n).mean() for c in DEFENSA))
            .unpivot(on=list(DEFENSA), index=["rival_id", "posicion"], variable_name="estadistica", value_name="concede")
            .with_columns(
                (pl.col("concede") / pl.col("concede").mean().over("posicion", "estadistica")).alias("indice"),
                pl.col("concede").rank("min", descending=True).over("posicion", "estadistica").cast(pl.Int32).alias("puesto"),
            )
            .select(pl.lit(ventana), "rival_id", "posicion", "estadistica", "concede", "indice", "puesto")
        )
        _copiar(
            con,
            "defensa_posicion",
            ["ventana", "equipo_id", "posicion", "estadistica", "concede", "indice", "puesto"],
            t.iter_rows(),
        )


def lesiones(con, estados: pl.DataFrame) -> None:
    con.execute("delete from lesiones")
    _muchos(
        con,
        "insert into lesiones (jugador_id, estado, motivo, fuente, actualizado)"
        " select %s, %s, %s, %s, %s where exists (select 1 from jugadores where id = %s)",
        [(*f, f[0]) for f in estados.select("jugador_id", "estado", "motivo", "fuente", "momento").iter_rows()],
    )


def proyecciones(con, corrida: int, ids: list[int], por_partido: dict[int, dict], filas: list[dict]) -> None:
    con.execute("delete from proyecciones where partido_id = any(%s)", (ids,))
    con.execute("delete from proyecciones_partido where partido_id = any(%s)", (ids,))
    campos = [
        "puntos_local",
        "puntos_visita",
        "margen",
        "total",
        "sigma_margen",
        "sigma_total",
        "prob_local",
        "ritmo",
        "descanso_local",
        "descanso_visita",
    ]
    _copiar(
        con,
        "proyecciones_partido",
        ["partido_id", "corrida_id", *campos],
        [(i, corrida, *(p[c] for c in campos)) for i, p in por_partido.items()],
    )
    directos = [
        "partido_id",
        "rival_id",
        "es_local",
        "estadistica",
        "media",
        "minutos",
        "prob_jugar",
        "estado_jugador",
        "pmf",
        "linea_referencia",
        "prob_mas",
        "promedio_temporada",
        "promedio_10",
    ]
    _copiar(
        con,
        "proyecciones",
        ["corrida_id", "jugador_id", "equipo_id", *directos, "factores"],
        [
            (
                corrida,
                f["jugador"]["id"],
                f["jugador"]["equipo_id"],
                *(f[c] for c in directos),
                json.dumps(f["factores"]),
            )
            for f in filas
        ],
    )


CAMPOS_PICK = (
    "tipo",
    "prob_modelo",
    "prob_mercado",
    "prob_final",
    "cuota",
    "casa",
    "cuota_justa",
    "cuota_minima",
    "ev",
    "fraccion_banca",
    "confianza",
    "razones",
)


LLAVE_PICK = ("partido_id", "jugador_id", "equipo_id", "fecha", "mercado", "lado", "linea")


def _insertar_pick(con, corrida: int, p: dict, solo_parlay: bool) -> int:
    columnas = [*LLAVE_PICK, *CAMPOS_PICK]
    # Un pick que se publicó como valor lo sigue siendo en el historial, aunque la cuota baje después.
    degrada = "picks.tipo <> 'referencia' and excluded.tipo = 'referencia'"
    cambios = ", ".join(f"{c} = case when {degrada} then picks.{c} else excluded.{c} end" for c in CAMPOS_PICK)
    # Una pata de parlay no cambia un pick recomendado que ya exista.
    efecto = "corrida_id = picks.corrida_id" if solo_parlay else (
        f"corrida_id = excluded.corrida_id, vigente = true, solo_parlay = false, {cambios},"
        " precio_en = case when picks.cuota_publicada is null then now() else picks.precio_en end,"
        " casa_publicada = coalesce(picks.casa_publicada, excluded.casa_publicada),"
        " cuota_publicada = coalesce(picks.cuota_publicada, excluded.cuota_publicada)"
    )  # fmt: skip
    consulta = (  # Solo nombres de columna fijos de este módulo.
        f"insert into picks (corrida_id, solo_parlay, vigente, cuota_publicada, casa_publicada, {', '.join(columnas)})"  # noqa: S608
        f" values (%s, %s, %s, %s, %s{', %s' * len(columnas)}) on conflict on constraint picks_jugada"
        f" do update set {efecto} returning id"
    )
    precio = (p["cuota"], p["casa"]) if p["tipo"] != "referencia" and not solo_parlay else (None, None)
    fila = con.execute(consulta, (corrida, solo_parlay, not solo_parlay, *precio, *(p[c] for c in columnas)))
    return fila.fetchone()["id"]


def picks(con, corrida: int, ids: list[int], nuevos: list[dict]) -> None:
    """Lo que deja de recomendarse pierde `vigente`, pero sigue en el registro y se liquida."""
    con.execute("update picks set vigente = false where partido_id = any(%s)", (ids,))
    for p in nuevos:
        p["id"] = _insertar_pick(con, corrida, p, solo_parlay=False)


def parlays(con, corrida: int, fechas: list, nuevos: list[dict]) -> None:
    con.execute(
        "update parlays y set vigente = false where fecha = any(%s) and resultado = 'pendiente'"
        # Un parlay con un partido ya empezado está en juego: se queda visible.
        " and not exists (select 1 from parlay_patas a join picks k on k.id = a.pick_id"
        " join partidos p on p.id = k.partido_id where a.parlay_id = y.id and p.inicio <= now())",
        (fechas,),
    )
    campos = ["fecha", "perfil", "nombre", "prob_conjunta", "prob_independiente", "cuota_justa", "cuota_minima", "cuota",
              "ev", "cuota_objetivo", "casa"]  # fmt: skip
    for y in nuevos:
        fila = con.execute(
            f"insert into parlays (corrida_id, {', '.join(campos)}) values (%s{', %s' * len(campos)}) returning id",  # noqa: S608
            (corrida, *(y[c] for c in campos)),
        ).fetchone()
        patas = [
            (fila["id"], n, _insertar_pick(con, corrida, p, solo_parlay=True), p["cuota"]) for n, p in enumerate(y["patas"], 1)
        ]
        _muchos(con, "insert into parlay_patas (parlay_id, orden, pick_id, cuota) values (%s, %s, %s, %s)", patas)
