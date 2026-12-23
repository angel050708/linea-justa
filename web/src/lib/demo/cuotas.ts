import type {
  Cuotas, Estadistica, LineaCuota, LineaPropia, LineasEvaluadas, ParlaySugerido, PartidoDetalle, PataCuota, PeticionLineas, PeticionSugerencia, Sugerencias,
} from "../contrato";
import type { Pata } from "../jugadas";
import { cuotaMinima, fraccionBanca, valorEsperado } from "../probabilidad";
import { redondear } from "./azar";
import { hoyEste } from "./fecha";
import { CASAS, capturaDemo, evaluar, lineasDePartido } from "./lineas";
import { detallesDelDia } from "./partidos";
import { combinar } from "./picks";

const memoria = new Map<string, LineaCuota[]>();
function lineasDel(fecha: string): LineaCuota[] {
  const guardadas = memoria.get(fecha);
  if (guardadas) return guardadas;
  const lineas = detallesDelDia(fecha).filter((partido) => partido.estado !== "final")
    .flatMap(lineasDePartido)
    .sort((a, b) => b.ev - a.ev);
  memoria.clear();
  memoria.set(fecha, lineas);
  return lineas;
}

export function cuotasDemo(consulta: URLSearchParams): Cuotas {
  const fecha = consulta.get("fecha") ?? hoyEste();
  const todas = lineasDel(fecha);
  const casa = consulta.get("casa");
  const numero = (clave: string, sin: number) => (consulta.has(clave) ? Number(consulta.get(clave)) : sin);
  const igual = (clave: string, valor: unknown) => !consulta.has(clave) || consulta.get(clave) === String(valor);
  const filtradas = todas
    .filter((una) => igual("partidoId", una.partidoId) && igual("jugadorId", una.jugador?.id) && igual("mercado", una.mercado) && (!casa || una.precios.some((precio) => precio.casa === casa)))
    .map((una) => {
      const precio = una.precios.find((candidato) => candidato.casa === casa);
      if (!precio) return una;
      const reparto = { gana: una.probFinal, nula: 0, pierde: 1 - una.probFinal };
      return { ...una, precios: [precio], ev: redondear(valorEsperado(reparto, precio.cuota), 4), fraccionBanca: redondear(fraccionBanca(reparto, precio.cuota), 4) };
    })
    .filter((una) => una.ev >= numero("evMin", -1) && una.precios[0]!.cuota >= numero("cuotaMin", 1) && una.precios[0]!.cuota <= numero("cuotaMax", Infinity))
    .sort((a, b) => b.ev - a.ev);
  const desde = numero("desde", 0);
  return {
    fecha, actualizada: todas.length ? capturaDemo() : null,
    casas: CASAS.map(({ id, nombre, tipo }) => ({ id, nombre, tipo, lineas: todas.filter((una) => una.precios.some((precio) => precio.casa === id)).length })),
    total: filtradas.length, bloqueadas: 0, lineas: filtradas.slice(desde, desde + numero("limite", 50)),
  };
}

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Las combinadas van primero: "puntos + rebotes" también contiene "puntos". */
const PALABRAS: [RegExp, Estadistica][] = [
  [/\bpra\b|puntos \+ rebotes \+ asistencias/, "pra"], [/\bpr\b|puntos \+ rebotes/, "pr"], [/\bpa\b|puntos \+ asistencias/, "pa"], [/\bra\b|rebotes \+ asistencias/, "ra"],
  [/\b(puntos|pts|points)\b/, "pts"], [/\b(rebotes|reb|rebounds)\b/, "reb"], [/\b(asistencias|ast|assists)\b/, "ast"], [/\b(triples|3p|threes)\b/, "fg3"], [/\b(robos|stl)\b/, "stl"], [/\b(tapones|blk)\b/, "blk"],
];

function leerRenglon(texto: string, partidos: PartidoDetalle[]): LineaPropia | string {
  const limpio = sinTildes(texto).replace(/(\d),(\d)/g, "$1.$2");
  const numeros = [...limpio.matchAll(/[+-]?\d+(?:\.\d+)?/g)].map((hallado) => Number(hallado[0]));
  const cuota = numeros.at(-1);
  if (cuota === undefined || cuota <= 1 || cuota > 1_000) return "Falta la cuota al final del renglón";
  const jugador = partidos.flatMap((partido) => partido.proyecciones.map((una) => una.jugador)).find((uno) => limpio.includes(sinTildes(uno.nombre)));
  const partido = partidos.find((uno) => (jugador ? uno.proyecciones.some((una) => una.jugador.id === jugador.id) : new RegExp(`\\b(${uno.local.abrev}|${uno.visita.abrev})\\b`, "i").test(limpio)));
  if (!partido) return "No encontré a ese jugador ni a ese equipo en los partidos del día";
  const pata = jugador ? leerProp(limpio, numeros, partido.id, jugador.id) : leerEquipo(limpio, numeros, partido);
  if (typeof pata === "string") return pata;
  const reparto = evaluar(partido, pata);
  if (!reparto || reparto.gana <= 0) return "No hay proyección para esa jugada";
  const ev = valorEsperado(reparto, cuota);
  const conMercado = !jugador || partido.proyecciones.some((una) => una.jugador.id === jugador.id && una.estadistica === pata.mercado && una.conMercado);
  return {
    texto, ...pata, jugador: jugador ?? null, equipoId: jugador?.equipoId ?? null, enfrentamiento: `${partido.visita.abrev} @ ${partido.local.abrev}`, cuota,
    probModelo: redondear(reparto.gana, 4), probMercado: conMercado ? redondear(reparto.gana, 4) : null, probFinal: redondear(reparto.gana, 4),
    cuotaMinima: redondear(cuotaMinima(reparto)!, 4), ev: redondear(ev, 4), fraccionBanca: redondear(fraccionBanca(reparto, cuota), 4),
  };
}

function leerProp(texto: string, numeros: number[], partidoId: number, jugadorId: number): Pata | string {
  const mercado = PALABRAS.find(([patron]) => patron.test(texto))?.[1];
  if (!mercado) return "No dice qué estadística es: puntos, rebotes, asistencias…";
  const linea = numeros.at(-2);
  if (linea === undefined || linea < 0) return "Falta la línea o la cuota";
  return { partidoId, jugadorId, mercado, lado: /\b(menos|under|u)\b/.test(texto) ? "menos" : "mas", linea };
}

function leerEquipo(texto: string, numeros: number[], partido: PartidoDetalle): Pata | string {
  const lado = new RegExp(`\\b${partido.local.abrev}\\b`, "i").test(texto) ? "local" : "visita";
  const linea = numeros.at(-2);
  const base = { partidoId: partido.id, jugadorId: null };
  if (linea === undefined) return { ...base, mercado: "ganador", lado, linea: null };
  if (linea > 150) return { ...base, mercado: "total", lado: /\b(menos|under)\b/.test(texto) ? "menos" : "mas", linea };
  return { ...base, mercado: "handicap", lado, linea };
}

export function evaluarLineasDemo({ fecha, texto }: PeticionLineas): LineasEvaluadas {
  const partidos = detallesDelDia(fecha ?? hoyEste());
  const leidas = texto.split("\n").map((renglon) => renglon.trim()).filter(Boolean).map((renglon) => ({ texto: renglon, leido: leerRenglon(renglon, partidos) }));
  return {
    lineas: leidas.flatMap(({ leido }) => (typeof leido === "string" ? [] : [leido])).sort((a, b) => b.ev - a.ev),
    noReconocidas: leidas.flatMap(({ texto: renglon, leido }) => (typeof leido === "string" ? [{ texto: renglon, motivo: leido }] : [])),
  };
}

const MAXIMO_CANDIDATAS = 13;

export function sugerirDemo({ fecha, cuotaObjetivo, patasMax, casa, candidatas }: PeticionSugerencia): Sugerencias {
  const partidos = new Map(detallesDelDia(fecha ?? hoyEste()).map((partido) => [partido.id, partido]));
  const bolsa: PataCuota[] = candidatas ?? lineasDel(fecha ?? hoyEste()).flatMap(({ partidoId, jugador, mercado, lado, linea, precios }) => {
    const precio = casa ? precios.find((uno) => uno.casa === casa) : precios[0];
    return precio && precio.cuota >= 1.2 ? [{ partidoId, jugadorId: jugador?.id ?? null, mercado, lado, linea, cuota: precio.cuota }] : [];
  });
  const evaluadas = bolsa.flatMap((pata) => {
    const partido = partidos.get(pata.partidoId);
    const reparto = partido && evaluar(partido, pata);
    return partido && reparto && reparto.gana > 0 ? [{ pata, partido, prob: reparto.gana, ev: valorEsperado(reparto, pata.cuota) }] : [];
  });
  const sujetos = new Set<string>();
  const mejores = evaluadas.sort((a, b) => b.ev - a.ev).filter(({ pata }) => {
    const sujeto = `${pata.partidoId}:${pata.jugadorId}`;
    return sujetos.has(sujeto) ? false : sujetos.add(sujeto);
  }).slice(0, MAXIMO_CANDIDATAS);
  if (mejores.length < 2) return { cuotaObjetivo, opciones: [], mensaje: "Hacen falta al menos dos jugadas de jugadores o partidos distintos." };

  const opciones: ParlaySugerido[] = [];
  const probar = (desde: number, elegidas: typeof mejores, cuota: number) => {
    if (elegidas.length >= 2 && cuota >= cuotaObjetivo * 0.95 && cuota <= cuotaObjetivo * 1.35) opciones.push(armarSugerido(elegidas, cuota, casa));
    if (elegidas.length === Math.min(patasMax, 5) || cuota > cuotaObjetivo * 1.35) return;
    for (let i = desde; i < mejores.length; i += 1) probar(i + 1, [...elegidas, mejores[i]!], cuota * mejores[i]!.pata.cuota);
  };
  probar(0, [], 1);
  const elegidas = opciones.sort((a, b) => b.ev - a.ev).slice(0, 3);
  const mensaje = !elegidas.length
    ? "Con esas jugadas no se llega a ese pago. Prueba con más jugadas o con otro pago."
    : elegidas[0]!.cuota < elegidas[0]!.cuotaMinima ? "Ninguno conviene hoy: todos pagan menos de lo que deberían." : null;
  return { cuotaObjetivo, opciones: elegidas, mensaje };
}

function armarSugerido(elegidas: { pata: PataCuota; partido: PartidoDetalle; prob: number }[], cuota: number, casa: string | null): ParlaySugerido {
  const { probConjunta, probIndependiente, cuotaMinima: minima } = combinar(elegidas.map((una) => una.prob), elegidas.map((una) => una.pata.partidoId));
  const reparto = { gana: probConjunta, nula: 0, pierde: 1 - probConjunta };
  return {
    patas: elegidas.map(({ pata, partido, prob }) => {
      const jugador = partido.proyecciones.find((una) => una.jugador.id === pata.jugadorId)?.jugador ?? null;
      return { ...pata, jugador, equipoId: jugador?.equipoId ?? null, enfrentamiento: `${partido.visita.abrev} @ ${partido.local.abrev}`, inicio: partido.inicio, prob: redondear(prob, 4) };
    }),
    cuota: redondear(cuota, 2), probConjunta, probIndependiente, cuotaMinima: minima, ev: redondear(valorEsperado(reparto, cuota), 4), fraccionBanca: redondear(fraccionBanca(reparto, cuota), 4), casa,
  };
}
