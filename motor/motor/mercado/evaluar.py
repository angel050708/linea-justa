"""Precio justo de cualquier jugada: el mercado sin margen, con un ajuste pequeño del modelo."""

import logging
from collections import defaultdict
from statistics import median

import numpy as np
from scipy.stats import norm

from motor.config import ESTADISTICAS
from motor.mercado import implicita, margen
from motor.modelos.distribucion import linea_equilibrada, prob_mas
from motor.modelos.jugadas import probabilidad

MARGEN_EV = 0.03
# Se reemplazan por los medidos contra precios reales (tabla contra_mercado).
PESO_INICIAL = {"prop": 0.10, "partido": 0.05}
PESO_MAXIMO = 0.35
REFERENCIA, DISCREPANCIA = "kalshi", 0.08
log = logging.getLogger(__name__)
CONTRARIO = {"mas": "menos", "menos": "mas", "local": "visita", "visita": "local"}


def espejo(mercado: str, linea: float | None) -> float | None:
    return -linea if mercado == "handicap" and linea is not None else linea


def pesos(con) -> dict[str, float]:
    fila = con.execute("select datos from contra_mercado").fetchone()
    medidos = {m["mercado"]: m["peso"] for m in fila["datos"]["porMercado"]} if fila else {}
    return {k: float(np.clip(v, 0, PESO_MAXIMO)) for k, v in medidos.items()}


class Evaluador:
    """Carga de una vez proyecciones y precios de los partidos, y evalúa sin volver a la base."""

    def __init__(self, con, partido_ids: list[int]) -> None:
        self._pesos = pesos(con)
        self.partidos = {f["partido_id"]: f for f in con.execute(
            "select pp.*, p.local_id, p.visita_id, p.fecha from proyecciones_partido pp join partidos p"
            " on p.id = pp.partido_id where pp.partido_id = any(%s)", (partido_ids,))}  # fmt: skip
        self.props = {(f["partido_id"], f["jugador_id"], f["estadistica"]): f for f in con.execute(
            "select partido_id, jugador_id, estadistica, equipo_id, estado_jugador, coalesce(pmf_modelo, pmf) as pmf"
            " from proyecciones where partido_id = any(%s)", (partido_ids,))}  # fmt: skip
        self.precios = con.execute(
            "select partido_id, jugador_id, mercado, linea, lado, casa, cuota, apertura, disponible from cuotas_vigentes"
            " where partido_id = any(%s)", (partido_ids,)
        ).fetchall()  # fmt: skip
        self._por_jugada = defaultdict(dict)
        for c in self.precios:
            self._por_jugada[_llave(c)][c["casa"]] = c
        self._mercado = {k: self._sin_margen(k, "cuota") for k in self._por_jugada}
        self._implicitas = self._ajustar()

    def peso(self, mercado: str) -> float:
        return self._pesos.get(mercado, PESO_INICIAL["prop" if mercado in ESTADISTICAS else "partido"])

    def _sin_margen(self, llave: tuple, campo: str) -> float | None:
        """Mediana entre casas que cotizan los dos lados de la misma línea."""
        partido, jugador, mercado, linea, lado = llave
        otro = self._por_jugada.get((partido, jugador, mercado, espejo(mercado, linea), CONTRARIO[lado]), {})
        pares = [(c[campo], otro[casa][campo]) for casa, c in self._por_jugada[llave].items() if casa in otro]
        return margen.consenso(pares, minimo=1)

    def movimiento(self, llave: tuple) -> float | None:
        antes, ahora = self._sin_margen(llave, "apertura"), self._mercado.get(llave)
        return None if antes is None or ahora is None else ahora - antes

    def _ajustar(self) -> dict:
        """Por jugador y estadística, o por partido, la distribución que implican los precios."""
        puntos = defaultdict(list)
        for (partido, jugador, mercado, linea, lado), p in self._mercado.items():
            if p is None or lado not in ("mas", "local"):
                continue
            if mercado in ("handicap", "ganador"):
                puntos[(partido, None, "margen")].append((-(linea or 0.0), p))
            else:
                puntos[(partido, jugador, mercado)].append((linea, p))
        salida = {}
        for llave, lista in puntos.items():
            partido, _, mercado = llave
            base = self.partidos.get(partido)
            if mercado in ("margen", "total"):
                if base:
                    salida[llave] = implicita.de_normal(lista, base[f"sigma_{mercado}"])
            elif prop := self.props.get(llave):
                salida[llave] = implicita.de_conteo(prop["pmf"], lista)
        return salida

    def pmf_final(self, partido_id: int, jugador_id: int, estadistica: str) -> np.ndarray | None:
        """Nulo si no hay precios de esa estadística."""
        mercado = self._implicitas.get((partido_id, jugador_id, estadistica))
        if mercado is None:
            return None
        return implicita.mezcla_conteo(self.props[(partido_id, jugador_id, estadistica)]["pmf"], mercado,
                                       self.peso(estadistica))  # fmt: skip

    def partido_final(self, partido_id: int) -> dict | None:
        p = self.partidos[partido_id]
        margen_m = self._implicitas.get((partido_id, None, "margen"))
        total_m = self._implicitas.get((partido_id, None, "total"))
        if margen_m is None:
            return None
        gana = self.evaluar(partido_id, None, "ganador", "local", None, 2.0)
        v_margen, v_total = self.peso("handicap"), self.peso("total")
        return {
            "margen": v_margen * p["margen"] + (1 - v_margen) * margen_m[0],
            "total": p["total"] if total_m is None else v_total * p["total"] + (1 - v_total) * total_m[0],
            "prob_local": gana["prob_final"],
        }

    def _prob_mercado(self, partido_id, jugador_id, mercado, lado, linea) -> float | None:
        """La cotizada si existe esa línea exacta; si no, la que implican las demás."""
        exacta = self._mercado.get((partido_id, jugador_id, mercado, linea, lado))
        if exacta is not None:
            return exacta
        implicada = self._implicitas.get((partido_id, jugador_id, "margen" if mercado in ("ganador", "handicap") else mercado))
        if implicada is None:
            return None
        if mercado in ESTADISTICAS:
            return probabilidad(mercado, lado, linea, pmf=implicada)
        media, sigma = implicada
        base = {"margen": media, "total": media, "sigma_margen": sigma, "sigma_total": sigma}
        base["prob_local"] = float(norm.cdf(media / sigma))
        return probabilidad(mercado, lado, linea, partido=base)

    def evaluar(self, partido_id: int, jugador_id: int | None, mercado: str, lado: str, linea: float | None,
                cuota: float) -> dict | None:  # fmt: skip
        partido, prop = self.partidos.get(partido_id), self.props.get((partido_id, jugador_id, mercado))
        if partido is None or (mercado in ESTADISTICAS and prop is None):
            return None
        modelo = probabilidad(mercado, lado, linea, pmf=prop and prop["pmf"], partido=partido)
        mercado_p = self._prob_mercado(partido_id, jugador_id, mercado, lado, linea)
        final = modelo if mercado_p is None else float(implicita.mezclar(modelo, mercado_p, self.peso(mercado)))
        return {
            "prob_modelo": modelo, "prob_mercado": mercado_p, "prob_final": final,
            "cuota_minima": margen.cuota_minima(final, MARGEN_EV), "ev": margen.ev(final, cuota),
            "fraccion_banca": margen.kelly(final, cuota),
        }  # fmt: skip


def _llave(c: dict) -> tuple:
    return c["partido_id"], c["jugador_id"], c["mercado"], c["linea"], c["lado"]


def descartar_discrepantes(con, partido_ids: list[int]) -> int:
    """Quita los precios que contradicen a la referencia: casi siempre son viejos, no un regalo.

    La referencia es Kalshi, la única casa cuya precisión está medida; si no cotiza, la mediana.
    """
    por_linea = defaultdict(lambda: defaultdict(dict))
    for c in con.execute("select * from cuotas_vigentes where partido_id = any(%s)", (partido_ids,)):
        # Los dos lados de una línea comparten grupo; el hándicap se nombra por la línea del local.
        linea = espejo(c["mercado"], c["linea"]) if c["lado"] == "visita" else c["linea"]
        por_linea[(c["partido_id"], c["jugador_id"], c["mercado"], linea)][c["casa"]][c["lado"]] = c["cuota"]
    fuera = []
    for (partido, jugador, mercado, linea), casas in por_linea.items():
        prob = {}
        for casa, lados in casas.items():
            a, b = (lados.get(x) for x in (("local", "visita") if mercado in ("ganador", "handicap") else ("mas", "menos")))
            if a and b:
                prob[casa] = margen.sin_margen(a, b)
        if len(prob) < 2:
            continue
        referencia = prob.get(REFERENCIA, median(prob.values()))
        fuera += [
            (partido, jugador, mercado, casa, linea, espejo(mercado, linea))
            for casa, p in prob.items()
            if abs(p - referencia) > DISCREPANCIA
        ]
    with con.cursor() as cursor:
        cursor.executemany(
            "delete from cuotas_vigentes where partido_id = %s and jugador_id is not distinct from %s and mercado = %s"
            " and casa = %s and (linea is null or linea = %s::real or linea = %s::real)",
            fuera,
        )
    return len(fuera)


def publicar(con, partido_ids: list[int]) -> Evaluador:
    """Rehace `lineas_mercado` y lleva los precios a las proyecciones publicadas."""
    if n := descartar_discrepantes(con, partido_ids):
        log.info("precios descartados por contradecir a la referencia: %d", n)
    ev = Evaluador(con, partido_ids)
    filas = []
    for llave, casas in ev._por_jugada.items():
        mejor = max(casas.values(), key=lambda c: c["cuota"])
        r = ev.evaluar(*llave[:3], llave[4], llave[3], mejor["cuota"])
        if r is None or r["prob_mercado"] is None:
            continue
        partido, jugador, mercado, linea, lado = llave
        p = ev.partidos[partido]
        equipo = (ev.props[(partido, jugador, mercado)]["equipo_id"] if jugador
                  else {"local": p["local_id"], "visita": p["visita_id"]}.get(lado))  # fmt: skip
        filas.append((partido, jugador, equipo, p["fecha"], mercado, lado, linea, r["prob_modelo"], r["prob_mercado"],
                      r["prob_final"], mejor["cuota"], mejor["casa"], r["cuota_minima"], r["ev"], r["fraccion_banca"],
                      ev.movimiento(llave)))  # fmt: skip
    con.execute("delete from lineas_mercado where partido_id = any(%s)", (partido_ids,))
    columnas = ("partido_id, jugador_id, equipo_id, fecha, mercado, lado, linea, prob_modelo, prob_mercado, prob_final,"
                " mejor_cuota, mejor_casa, cuota_minima, ev, fraccion_banca, movimiento")  # fmt: skip
    with con.cursor().copy(f"copy lineas_mercado ({columnas}) from stdin") as copia:
        for f in filas:
            copia.write_row(f)
    _llevar_a_proyecciones(con, ev, partido_ids)
    return ev


def _llevar_a_proyecciones(con, ev: Evaluador, partido_ids: list[int]) -> None:
    """Con precios se publica la mezcla; si la casa los retira, vuelve la distribución del modelo."""
    con.execute("update proyecciones set pmf_modelo = pmf where partido_id = any(%s) and pmf_modelo is null", (partido_ids,))
    nuevas = []
    for llave, prop in ev.props.items():
        final = ev.pmf_final(*llave)
        pmf = np.asarray(prop["pmf"] if final is None else final, float)
        pmf = np.round(pmf / pmf.sum(), 6)
        nuevas.append((pmf.tolist(), float(pmf @ np.arange(len(pmf))), *con_linea(pmf), final is not None, *llave))
    finales = [(ev.partido_final(i) or {}, i) for i in ev.partidos]
    with con.cursor() as cursor:
        cursor.executemany(
            "update proyecciones set pmf = %s, media = %s, linea_referencia = %s, prob_mas = %s, con_mercado = %s"
            " where partido_id = %s and jugador_id = %s and estadistica = %s",
            nuevas,
        )
        cursor.executemany(
            "update proyecciones_partido set margen_final = %s, total_final = %s, prob_local_final = %s where partido_id = %s",
            [(f.get("margen"), f.get("total"), f.get("prob_local"), i) for f, i in finales],
        )


def con_linea(pmf: np.ndarray) -> tuple[float, float]:
    """Línea .5 más pareja de esa distribución y su probabilidad de más."""
    linea = float(linea_equilibrada(pmf[None, :])[0])
    return linea, float(prob_mas(pmf[None, :], linea)[0])
