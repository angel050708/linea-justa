import type { Estadistica, JugadorBreve, PartidoJugador, Posicion, PromediosJugador } from "../contrato";
import { binomialNegativa, crearAzar, redondear } from "./azar";
import { EQUIPOS } from "./equipos";
import { sumarDias } from "./fecha";

// Nombres inventados: no corresponden a jugadores reales.
const NOMBRES = ["Teo", "Iván", "Marlon", "Deshir", "Ozías", "Kelvo", "Bruno", "Ramsés", "Jarek", "Tadeo", "Emir", "Osmán", "Lázaro", "Quentin", "Nahúm", "Vasco", "Joran"];
const APELLIDOS = [
  "Maradiaga", "Duarte", "Okonjima", "Pallisard", "Varnett", "Izaguirre", "Bellorín", "Stokvar", "Calderara", "Funes-Reid", "Mbayo",
  "Tróchez", "Haldane", "Zúniga", "Ferrault", "Köllmar", "Oduyale", "Amador", "Whitlowe", "Lagos", "Drăgan", "Sevilla", "Montjoy",
  "Rosell", "Petković", "Baquedano", "Lindqvar", "Osei-Banda", "Cantarero",
];

export type Basica = "pts" | "reb" | "ast" | "fg3" | "stl" | "blk" | "tov";
export const BASICAS: Basica[] = ["pts", "reb", "ast", "fg3", "stl", "blk", "tov"];
export const PARTES: Record<Estadistica, Basica[]> = {
  pts: ["pts"], reb: ["reb"], ast: ["ast"], fg3: ["fg3"], stl: ["stl"], blk: ["blk"], tov: ["tov"],
  pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"],
};

export interface JugadorDemo extends JugadorBreve {
  minutos: number;
  porMinuto: Record<Basica, number>;
}

const PLANTILLA: { posicion: Posicion; minutos: number; carga: number }[] = [
  { posicion: "G", minutos: 35.5, carga: 1.32 }, { posicion: "F", minutos: 34, carga: 1.18 }, { posicion: "C", minutos: 31.5, carga: 1.02 },
  { posicion: "G", minutos: 31, carga: 0.98 }, { posicion: "F", minutos: 28.5, carga: 0.82 }, { posicion: "G", minutos: 23.5, carga: 0.9 },
  { posicion: "F", minutos: 20, carga: 0.78 }, { posicion: "C", minutos: 16.5, carga: 0.84 }, { posicion: "G", minutos: 13, carga: 0.74 },
];
/** Con un doble cero y uno sin dorsal, como en los datos reales. */
const DORSALES = ["0", "23", "15", "7", "34", "00", "11", "41", null];
const RITMO_POSICION: Record<Posicion, Record<Basica, number>> = {
  G: { pts: 0.56, reb: 0.11, ast: 0.175, fg3: 0.077, stl: 0.034, blk: 0.009, tov: 0.07 },
  F: { pts: 0.52, reb: 0.185, ast: 0.09, fg3: 0.056, stl: 0.03, blk: 0.02, tov: 0.05 },
  C: { pts: 0.5, reb: 0.32, ast: 0.075, fg3: 0.02, stl: 0.024, blk: 0.046, tov: 0.055 },
};

function crearPlantel(equipoId: number): JugadorDemo[] {
  return PLANTILLA.map(({ posicion, minutos, carga }, puesto) => {
    const orden = (equipoId - 1) * PLANTILLA.length + puesto;
    const azar = crearAzar(7_000 + orden);
    const porMinuto = Object.fromEntries(
      BASICAS.map((clave) => [clave, RITMO_POSICION[posicion][clave] * (clave === "pts" || clave === "ast" ? carga : 1) * azar.entre(0.8, 1.25)]),
    ) as Record<Basica, number>;
    return {
      id: 1_000 + orden,
      nombre: `${NOMBRES[orden % NOMBRES.length]} ${APELLIDOS[orden % APELLIDOS.length]}`,
      posicion, equipoId, dorsal: DORSALES[puesto] ?? null, porMinuto,
      minutos: redondear(minutos * azar.entre(0.95, 1.05), 1),
    };
  });
}

export const PLANTELES = new Map(EQUIPOS.map((equipo) => [equipo.id, crearPlantel(equipo.id)]));
export const JUGADORES = [...PLANTELES.values()].flat();
export const breve = ({ id, nombre, posicion, equipoId, dorsal }: JugadorDemo): JugadorBreve => ({ id, nombre, posicion, equipoId, dorsal });

export const DISPERSION: Record<Estadistica, number> = { pts: 13, reb: 12, ast: 10, fg3: 9, stl: 14, blk: 8, tov: 14, pra: 20, pr: 17, pa: 16, ra: 14 };

export const mediaBase = (jugador: JugadorDemo, estadistica: Estadistica) =>
  PARTES[estadistica].reduce((suma, parte) => suma + jugador.porMinuto[parte] * jugador.minutos, 0);

export function sortear(pmf: number[], tiro: number): number {
  let acumulada = 0;
  const indice = pmf.findIndex((p) => (acumulada += p) >= tiro);
  return indice === -1 ? pmf.length - 1 : indice;
}


export function historialDe(jugador: JugadorDemo, hoy: string): PartidoJugador[] {
  const azar = crearAzar(90_000 + jugador.id);
  return Array.from({ length: 27 }, (_, i) => {
    const minutos = Math.max(6, jugador.minutos + azar.normal() * 4);
    const numeros = Object.fromEntries(
      BASICAS.map((clave) => [clave, sortear(binomialNegativa(jugador.porMinuto[clave] * minutos, DISPERSION[clave]), azar.siguiente())]),
    ) as Record<Basica, number>;
    numeros.pts = Math.max(numeros.pts, numeros.fg3 * 3);
    return {
      partidoId: 400_000 + jugador.id * 50 + i,
      fecha: sumarDias(hoy, -1 - Math.round(i * 2.1)),
      rivalId: ((jugador.equipoId + i * 4 + 2) % 30) + 1,
      esLocal: i % 2 === 0,
      titular: jugador.minutos > 27,
      min: Math.round(minutos),
      ...numeros,
    };
  }).filter((partido) => partido.rivalId !== jugador.equipoId);
}

export function promediar(partidos: PartidoJugador[]): PromediosJugador {
  const media = (clave: Basica | "min") =>
    partidos.length ? redondear(partidos.reduce((suma, partido) => suma + partido[clave], 0) / partidos.length, 1) : 0;
  const promedios = Object.fromEntries(BASICAS.map((clave) => [clave, media(clave)])) as Record<Basica, number>;
  const min = media("min");
  const tiros = promedios.pts * 0.43;
  return {
    juegos: partidos.length, min, ...promedios,
    usoPct: min ? redondear(Math.min(0.38, 0.08 + (promedios.pts / min) * 0.24), 3) : 0,
    tsPct: tiros ? redondear(0.52 + Math.min(0.12, promedios.fg3 * 0.03), 3) : 0,
  };
}
