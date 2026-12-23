"""Convierte las salidas del modelo en proyecciones listas para publicar."""

import numpy as np
import polars as pl

from motor.config import COMBINADAS, ESTADISTICAS
from motor.modelos import distribucion
from motor.modelos.almacen import Paquete
from motor.modelos.jugador import linea_base

MIN_PUBLICAR = 10.0
NOMBRES = {
    "pts": "puntos",
    "reb": "rebotes",
    "ast": "asistencias",
    "fg3": "triples",
    "stl": "robos",
    "blk": "tapones",
    "tov": "pérdidas",
}
PUESTOS = {"G": "bases y escoltas", "F": "aleros", "C": "pívots"}
ORDEN_FACTORES = ("minutos", "forma", "rival", "ritmo", "bajas", "historial", "contexto")


def _porcentaje(efecto: float) -> str:
    cambio = round((efecto - 1) * 100)
    return "igual" if cambio == 0 else f"{abs(cambio)} % {'más' if cambio > 0 else 'menos'}"


def _texto(clave: str, fila: dict, s: str) -> str:
    principal = COMBINADAS.get(s, (s,))[0]
    if clave == "minutos":
        return f"{fila['min_proy']:.0f} minutos proyectados; suele jugar {fila['min_l'] or 0:.0f}"
    if clave == "forma":
        cambio = _porcentaje(fila[f"rel_{principal}"])
        return f"Últimos partidos: {cambio} {NOMBRES[principal]} por minuto que su nivel habitual"
    if clave == "rival":
        return (
            f"El rival concede {_porcentaje(fila[f'riv_t_{principal}'])} {NOMBRES[principal]} "
            f"de lo esperado a {PUESTOS[fila['posicion']]}"
        )
    if clave == "ritmo":
        return f"Ritmo esperado: {_porcentaje(fila['ritmo_rel'])} posesiones que la media"
    if clave == "bajas":
        libres = max(fila["libre_min"], 0)
        return (
            f"Las bajas del equipo dejan libres unos {libres:.0f} minutos"
            if libres >= 4
            else "Sin bajas nuevas que cambien su papel"
        )
    if clave == "historial":
        return f"Contra este rival ha rendido {_porcentaje(fila[f'hist_{principal}'])} que su nivel (ajustado por muestra)"
    dias = int(fila["descanso"] or 0)
    return ("En casa" if fila["es_local"] else "De visita") + f", a {dias} día{'s' if dias != 1 else ''} de su último partido"


def _factores(paquete: Paquete, filas: pl.DataFrame, s: str, simples: dict) -> list[list[dict]]:
    partes = COMBINADAS.get(s, (s,))
    pesos = np.column_stack([filas[f"mu_{p}"].to_numpy() for p in partes])
    pesos = pesos / pesos.sum(axis=1, keepdims=True)
    salida = []
    for i, fila in enumerate(filas.iter_rows(named=True)):
        efectos = {c: sum(pesos[i, j] * simples[p][i].get(c, 1.0) for j, p in enumerate(partes)) for c in ORDEN_FACTORES}
        salida.append([{"clave": c, "efecto": round(e, 3), "texto": _texto(c, fila, s)} for c, e in efectos.items()])
    return salida


def proyecciones(paquete: Paquete, filas: pl.DataFrame) -> list[dict]:
    """`filas`: variables de partidos por jugar. Una salida por jugador y estadística."""
    filas = paquete.jugador.proyectar(filas).filter(
        (pl.col("min_proy") >= MIN_PUBLICAR) & (pl.col("prob_jugar") >= 0.05) & pl.col("min_l").is_not_null()
    )
    if filas.is_empty():
        return []
    simples = {p: paquete.jugador.explicar(filas, p) for p in NOMBRES}
    salida = []
    for s in ESTADISTICAS:
        tabla, linea = (
            paquete.jugador.pmf(filas, s),
            paquete.jugador.linea_estimada(filas, s),
        )
        prob = distribucion.prob_mas(tabla, linea)
        # Lo que daría un cálculo simple en esa misma línea: la ventaja del modelo es la diferencia.
        simple = distribucion.pmf(s, linea_base(filas, s), filas["min_proy"], paquete.jugador.dispersion[s])
        prob_simple = distribucion.prob_mas(simple, linea)
        medias = tabla @ np.arange(tabla.shape[1])
        factores = _factores(paquete, filas, s, simples)
        partes = COMBINADAS.get(s, (s,))
        for i, f in enumerate(filas.iter_rows(named=True)):

            def promedio(sufijo, f=f, partes=partes):
                return float(sum(f[f"{p}_{sufijo}"] if f[f"{p}_{sufijo}"] is not None else f[f"base_{p}"] for p in partes))

            salida.append(
                {
                    "partido_id": f["partido_id"],
                    "jugador": {
                        "id": f["jugador_id"],
                        "nombre": f["nombre"],
                        "posicion": f["posicion"],
                        "equipo_id": f["equipo_id"],
                        "dorsal": None,  # El modelo no lo conoce: lo pone la API.
                    },
                    "rival_id": f["rival_id"],
                    "es_local": bool(f["es_local"]),
                    "estadistica": s,
                    "media": float(medias[i]),
                    "minutos": float(f["min_proy"]),
                    "estado_jugador": f["estado"],
                    "prob_jugar": min(float(f["prob_jugar"]), 0.98),
                    "pmf": _compacta(tabla[i]),
                    "linea_referencia": float(linea[i]),
                    "prob_mas": float(prob[i]),
                    "promedio_temporada": promedio("temp"),
                    "promedio_10": promedio("10"),
                    "factores": factores[i],
                    "_estabilidad": float(f["min_desv"] or 99),
                    "_libre_min": float(f["libre_min"]),
                    "_prob_simple": float(prob_simple[i]),
                }
            )
    return salida


def _compacta(fila: np.ndarray) -> list[float]:
    """Recorta la cola despreciable y renormaliza."""
    ultimo = int(np.nonzero(fila > 1e-5)[0][-1]) + 1
    corta = np.round(fila[:ultimo] / fila[:ultimo].sum(), 6)
    return corta.tolist()


def proyeccion_partido(paquete: Paquete, tabla: pl.DataFrame) -> dict[int, dict]:
    m = paquete.partido
    return {
        f["partido_id"]: {
            "puntos_local": (f["mu_total"] + f["mu_margen"]) / 2,
            "puntos_visita": (f["mu_total"] - f["mu_margen"]) / 2,
            "margen": f["mu_margen"],
            "total": f["mu_total"],
            "sigma_margen": m.sigma_margen,
            "sigma_total": m.sigma_total,
            "prob_local": f["prob_local"],
            "ritmo": f["ritmo_esperado"],
            "descanso_local": int(f["descanso_l"]),
            "descanso_visita": int(f["descanso_v"]),
        }
        for f in m.proyectar(tabla).iter_rows(named=True)
    }
