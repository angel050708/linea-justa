"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Ficha, Pata } from "@/lib/jugadas";

/** Una jugada guardada en el parlay que el usuario está armando. Vive en este navegador. */
export interface PataGuardada {
  pata: Pata;
  sujeto: string;
  apuesta: string;
  enfrentamiento: string;
  inicio: string;
  prob: number;
  /** Lo que paga una casa de verdad. Sin él, para seguirla hay que escribir cuánto pagan. */
  cuota?: number;
  /** Para pintarla con el color de su equipo. Los totales son de los dos y no lo llevan. */
  equipo?: Ficha | null;
}

const LLAVE = "linea-justa:parlay";
export const MAXIMO_PATAS = 12;
const VIGENCIA_MS = 6 * 60 * 60 * 1000;
const VACIO: PataGuardada[] = [];

let textoLeido: string | null = null;
let memoria = VACIO;
const oyentes = new Set<() => void>();

const esPata = (valor: unknown): valor is PataGuardada => {
  const una = valor as Partial<PataGuardada> | null;
  return typeof una?.pata?.partidoId === "number" && typeof una.sujeto === "string" && typeof una.apuesta === "string" && typeof una.inicio === "string" && typeof una.prob === "number";
};

function interpretar(texto: string | null): PataGuardada[] {
  try {
    const datos: unknown = JSON.parse(texto ?? "[]");
    return Array.isArray(datos) ? datos.filter(esPata).filter((una) => Date.parse(una.inicio) + VIGENCIA_MS > Date.now()) : VACIO;
  } catch {
    return VACIO;
  }
}

function leer(): PataGuardada[] {
  const texto = localStorage.getItem(LLAVE);
  if (texto !== textoLeido) {
    textoLeido = texto;
    memoria = interpretar(texto);
  }
  return memoria;
}

function guardar(patas: PataGuardada[]) {
  localStorage.setItem(LLAVE, JSON.stringify(patas));
  oyentes.forEach((avisar) => avisar());
}

function suscribir(avisar: () => void) {
  oyentes.add(avisar);
  window.addEventListener("storage", avisar);
  return () => {
    oyentes.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}

const mismaJugada = (a: Pata, b: Pata) => a.partidoId === b.partidoId && a.jugadorId === b.jugadorId && a.mercado === b.mercado;
const identica = (a: Pata, b: Pata) => mismaJugada(a, b) && a.lado === b.lado && a.linea === b.linea;

export function useBoleto() {
  const patas = useSyncExternalStore(suscribir, leer, () => VACIO);
  const contiene = useCallback((pata: Pata) => patas.some((una) => identica(una.pata, pata)), [patas]);
  return {
    patas,
    contiene,
    lleno: patas.length >= MAXIMO_PATAS,
    /** La misma estadística del mismo jugador no puede ir dos veces: la nueva línea reemplaza a la anterior. */
    agregar: (nueva: PataGuardada) => guardar([...leer().filter((una) => !mismaJugada(una.pata, nueva.pata)), nueva].slice(-MAXIMO_PATAS)),
    quitar: (pata: Pata) => guardar(leer().filter((una) => !identica(una.pata, pata))),
    vaciar: () => guardar([]),
  };
}
