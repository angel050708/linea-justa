"""«Quiero un parlay que pague X»: la combinación con mejor valor esperado que llega a ese precio."""

import math
from collections import defaultdict
from datetime import date

from motor.config import ESTADISTICAS
from motor.mercado import margen
from motor.mercado.evaluar import Evaluador
from motor.modelos.parlay import correlaciones, resumen
from motor.picks.seleccion import DISPONIBLE_MINIMO, EV_SOSPECHOSO, tema

HOLGURA = 1.25  # se acepta que pague hasta 25 % más de lo pedido
PASOS = 240
ANCHO_TRAMO, POR_TRAMO = 0.18, 3  # cada tramo sube la cuota cerca de 20 %
PROB = (0.12, 0.93)
MARGEN_EV = 0.05
OPCIONES = 3


def candidatas_de_precios(ev: Evaluador, casa: str | None) -> list[dict]:
    estados = {k: p["estado_jugador"] for k, p in ev.props.items()}
    salida = []
    for c in ev.precios:
        llave = (c["partido_id"], c["jugador_id"], c["mercado"])
        if (casa and c["casa"] != casa) or (c["disponible"] is not None and c["disponible"] < DISPONIBLE_MINIMO):
            continue
        if c["mercado"] in ESTADISTICAS and estados.get(llave) not in ("disponible", "probable"):
            continue
        salida.append(dict(c))
    return salida


def evaluar(ev: Evaluador, crudas: list[dict], con_precio_real: bool) -> list[dict]:
    listas = []
    for c in crudas:
        r = ev.evaluar(c["partido_id"], c["jugador_id"], c["mercado"], c["lado"], c["linea"], c["cuota"])
        if r is None or not PROB[0] <= r["prob_final"] <= PROB[1]:
            continue
        # Sin precio de mercado con qué comparar, una cuota "demasiado buena" solo refleja un error del modelo.
        if r["ev"] > EV_SOSPECHOSO or (con_precio_real and r["prob_mercado"] is None):
            continue
        prop = ev.props.get((c["partido_id"], c["jugador_id"], c["mercado"]))
        listas.append({**c, "prob": r["prob_final"], "ev": r["ev"], "equipo_id": prop and prop["equipo_id"]})
    return listas


def _mejor(por_partido: dict[int, list[dict]], objetivo: float, patas_max: int) -> list[dict] | None:
    """Mochila: una pata por partido, suma de log(cuota) en el rango pedido, máximo log(prob x cuota)."""
    tope = math.log(objetivo * HOLGURA)
    paso = tope / PASOS
    minimo = math.ceil(math.log(objetivo) / paso - 1e-9)
    estados: dict[tuple[int, int], tuple[float, tuple]] = {(0, 0): (0.0, ())}
    for patas in por_partido.values():
        nuevos = dict(estados)
        for (n, usado), (valor, elegidas) in estados.items():
            if n == patas_max:
                continue
            for p in patas:
                # Hacia abajo: nunca se promete más de lo que paga.
                llega = usado + int(math.log(p["cuota"]) / paso)
                if llega > PASOS:
                    continue
                total = valor + math.log(p["prob"] * p["cuota"])
                if total > nuevos.get((n + 1, llega), (-math.inf,))[0]:
                    nuevos[(n + 1, llega)] = (total, (*elegidas, p))
        estados = nuevos
    finales = [v for (n, usado), v in estados.items() if n >= 2 and usado >= minimo]
    return list(max(finales, key=lambda v: v[0])[1]) if finales else None


def _agrupar(listas: list[dict], unidad: str) -> dict:
    """Las mejores de cada partido (o jugador) en cada tramo de cuota.

    Sin tramos quedarían solo favoritas de 1.10, que son las de menor pérdida, y no se llegaría a ningún objetivo.
    """
    grupos, llenos = defaultdict(list), defaultdict(int)
    for p in sorted(listas, key=lambda p: -p["ev"]):
        llave = p["partido_id"] if unidad == "partido" else tema(p)
        tramo = (llave, int(math.log(p["cuota"]) / ANCHO_TRAMO))
        if llenos[tramo] < POR_TRAMO:
            llenos[tramo] += 1
            grupos[llave].append(p)
    return grupos


def _opcion(patas: list[dict], partidos: dict[int, dict], tabla: dict, casa: str | None) -> dict:
    listas = [{**p, "signo": 1 if p["lado"] in ("mas", "local") else -1, "local_id": partidos[p["partido_id"]]["local_id"]}
              for p in patas]  # fmt: skip
    r, cuota = resumen(listas, tabla), math.prod(p["cuota"] for p in patas)
    conjunta = r["probConjunta"]
    # En un mismo partido la casa ya cobra la correlación: contarla como ventaja sería inventar un pago.
    repite = len({p["partido_id"] for p in patas}) < len(patas)
    segura = min(conjunta, r["probIndependiente"]) if repite else conjunta
    return {
        "patas": patas, "cuota": cuota, "prob_conjunta": conjunta, "prob_independiente": r["probIndependiente"],
        "cuota_minima": margen.cuota_minima(segura, MARGEN_EV), "ev": margen.ev(segura, cuota),
        "fraccion_banca": margen.kelly(segura, cuota, tope=0.01), "casa": casa,
    }  # fmt: skip


def armar(
    ev: Evaluador, grupos: dict[str | None, list[dict]], objetivo: float, patas_max: int, tabla: dict,
    mismo_partido: bool = True,
) -> list[dict]:  # fmt: skip
    """`grupos`: jugadas por casa. Un parlay se apuesta en una sola, así que se arma con cada una y se comparan.

    Una jugada por partido; solo si ninguna casa llega así, varias del mismo partido.
    """
    for unidad in ("partido", "jugador") if mismo_partido else ("partido",):
        opciones = [o for casa, x in grupos.items() if x for o in _opciones(ev, x, objetivo, patas_max, tabla, casa, unidad)]
        if opciones:
            return sorted(opciones, key=lambda o: -o["ev"])[:OPCIONES]
    return []


def _opciones(ev: Evaluador, listas, objetivo, patas_max, tabla, casa, unidad: str) -> list[dict]:
    opciones, vetadas = [], set()
    while len(opciones) < OPCIONES:
        libres = [p for p in listas if id(p) not in vetadas]
        patas = _mejor(_agrupar(libres, unidad), objetivo, patas_max)
        if patas is None:
            break
        opciones.append(_opcion(patas, ev.partidos, tabla, casa))
        vetadas.add(id(max(patas, key=lambda p: p["ev"])))  # la siguiente opción tiene que ser distinta
    return opciones


def _mensaje(opciones: list[dict], objetivo: float, hubo: bool) -> str | None:
    if not hubo:
        return "Todavía no hay precios para esa fecha. Suelen abrir la noche anterior."
    if not opciones:
        return f"Con estas jugadas no se llega a una cuota de {objetivo:g}. Sube el máximo de patas o baja el objetivo."
    mejor = opciones[0]
    avisos = []
    if mejor["ev"] < 0:
        avisos.append(f"Con los precios de ahora ninguno conviene: el menos malo pierde {-100 * mejor['ev']:.0f} de cada 100.")
    if len({p["partido_id"] for p in mejor["patas"]}) < len(mejor["patas"]):
        avisos.append("Hay jugadas del mismo partido: tu casa puede pagar menos que la multiplicación de las cuotas.")
    return " ".join(avisos) or None


def sugerir(con, fecha: date | None, cuota_objetivo: float, patas_max: int, casa: str | None,
            candidatas: list[dict] | None) -> dict:  # fmt: skip
    filas = con.execute(
        "select p.id, p.fecha, p.inicio, v.abrev || ' @ ' || l.abrev as enfrentamiento from partidos p"
        " join equipos l on l.id = p.local_id join equipos v on v.id = p.visita_id"
        " where p.estado = 'programado' and p.inicio > now() and p.fecha = coalesce(%s::date, (select min(fecha) from partidos"
        "   where estado = 'programado' and inicio > now()))", (fecha,)
    ).fetchall()  # fmt: skip
    partidos = {f["id"]: f for f in filas}
    ev = Evaluador(con, list(partidos))
    if candidatas is None:
        # Un parlay se apuesta en una sola casa: se arma con cada una y se comparan.
        casas = [casa] if casa else sorted({c["casa"] for c in ev.precios})
        grupos = {c: evaluar(ev, candidatas_de_precios(ev, c), con_precio_real=True) for c in casas}
    else:
        propias = [c for c in candidatas if c["partido_id"] in partidos]
        grupos = {casa: evaluar(ev, propias, con_precio_real=False)}
    tabla = correlaciones(con)
    opciones = armar(ev, grupos, cuota_objetivo, patas_max, tabla)
    nombres = {f["id"]: f for f in con.execute(
        "select id, nombre, posicion, equipo_id, dorsal from jugadores where id = any(%s)",
        ([p["jugador_id"] for o in opciones for p in o["patas"] if p["jugador_id"]],))}  # fmt: skip
    for o in opciones:
        o["patas"] = [_presentar(p, partidos, nombres, ev) for p in o["patas"]]
    return {"cuota_objetivo": cuota_objetivo, "opciones": opciones,
            "mensaje": _mensaje(opciones, cuota_objetivo, any(grupos.values()))}  # fmt: skip


def _presentar(p: dict, partidos: dict, nombres: dict, ev: Evaluador) -> dict:
    partido, base = partidos[p["partido_id"]], ev.partidos[p["partido_id"]]
    jugador = nombres.get(p["jugador_id"])
    equipo = jugador["equipo_id"] if jugador else {"local": base["local_id"], "visita": base["visita_id"]}.get(p["lado"])
    return {
        **{c: p[c] for c in ("partido_id", "jugador_id", "mercado", "lado", "linea", "cuota", "prob")},
        "jugador": jugador, "equipo_id": equipo, "enfrentamiento": partido["enfrentamiento"], "inicio": partido["inicio"],
    }  # fmt: skip
