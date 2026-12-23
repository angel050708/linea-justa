"use client";

import { useState, type CSSProperties } from "react";
import { tonoEquipo } from "@/lib/color";
import type { DefensaPosicion, TablaDefensa } from "@/lib/contrato";
import { cambio, decimal } from "@/lib/formato";
import { COLUMNAS_DEFENSA } from "./celda-defensa";
import estilos from "./ranking-defensas.module.css";

type Posicion = DefensaPosicion["posicion"];
type Estadistica = DefensaPosicion["estadistica"];
const POSICIONES: [Posicion, string, string][] = [["todas", "Todos", ""], ["G", "Bases y escoltas", " los bases y escoltas"], ["F", "Aleros", " los aleros"], ["C", "Pívots", " los pívots"]];
const PREGUNTA: Record<Estadistica, string> = {
  pts: "A quién le anotan más", fg3: "A quién le meten más triples", reb: "A quién le sacan más rebotes", ast: "Contra quién reparten más asistencias", stl: "A quién le roban más", blk: "A quién le ponen más tapones",
};
const NOMBRE = Object.fromEntries(COLUMNAS_DEFENSA) as Record<Estadistica, string>;

/** Una sola pregunta a la vez: el promedio de la liga es la línea y cada equipo se aleja de ella. */
export function RankingDefensas({ tabla: { equipos, filas }, hoy }: { tabla: TablaDefensa; hoy: Record<number, string> }) {
  const [posicion, setPosicion] = useState<Posicion>("todas");
  const [estadistica, setEstadistica] = useState<Estadistica>("pts");
  const celdas = new Map(filas.filter((fila) => fila.posicion === posicion && fila.estadistica === estadistica).map((fila) => [fila.equipoId, fila]));
  const orden = equipos.flatMap((equipo) => (celdas.has(equipo.id) ? [{ equipo, celda: celdas.get(equipo.id)! }] : [])).sort((a, b) => b.celda.indice - a.celda.indice);
  const tope = Math.max(0.05, ...orden.map(({ celda }) => Math.abs(celda.indice - 1)));
  return (
    <section className="seccion">
      <div className="opciones" role="group" aria-label="Qué conceden">
        {COLUMNAS_DEFENSA.map(([clave]) => <button key={clave} type="button" aria-pressed={clave === estadistica} onClick={() => setEstadistica(clave)}>{NOMBRE[clave] === "Asist." ? "Asistencias" : NOMBRE[clave]}</button>)}
      </div>
      <div className="opciones" role="group" aria-label="Posición del rival">
        {POSICIONES.map(([clave, nombre]) => <button key={clave} type="button" aria-pressed={clave === posicion} onClick={() => setPosicion(clave)}>{nombre}</button>)}
      </div>
      <h2>{PREGUNTA[estadistica]}{POSICIONES.find(([clave]) => clave === posicion)![2]}</h2>
      {!orden.length && <p className="suave">Todavía no hay partidos suficientes para comparar defensas.</p>}
      <ol className={estilos.ranking}>
        {orden.map(({ equipo, celda }) => (
          <li key={equipo.id} style={{ "--tono": tonoEquipo(equipo), "--largo": (Math.abs(celda.indice - 1) / tope) * 50 } as CSSProperties}>
            <span className={estilos.quien}><b translate="no">{equipo.nombre}</b>{hoy[equipo.id] && <small>Hoy contra <span translate="no">{hoy[equipo.id]}</span></small>}</span>
            <span className={estilos.eje} aria-hidden="true"><i data-menos={celda.indice < 1 || undefined} /></span>
            <span className={estilos.cuanto}><b>{cambio(celda.indice)}</b><small>{decimal(celda.concede)} por partido</small></span>
          </li>
        ))}
      </ol>
    </section>
  );
}
