"use client";

import { useState } from "react";
import type { Equipo, Estadistica, Proyeccion } from "@/lib/contrato";
import { cuantil } from "@/lib/probabilidad";
import { FilaProyeccion } from "./fila-proyeccion";
import estilos from "./fila-proyeccion.module.css";
import { SelectorEstadistica } from "./selector-estadistica";

interface Props {
  proyecciones: Proyeccion[];
  equipos: [Equipo, Equipo];
  inicio: string;
  enfrentamiento: string;
}

export function ProyeccionesPartido({ proyecciones, equipos, inicio, enfrentamiento }: Props) {
  const [estadistica, setEstadistica] = useState<Estadistica>("pts");
  const [equipoId, setEquipoId] = useState<number | null>(null);
  const filas = proyecciones
    .filter((una) => una.estadistica === estadistica && (equipoId === null || una.jugador.equipoId === equipoId))
    .sort((a, b) => b.media - a.media);
  const tope = Math.max(1, ...filas.map((una) => cuantil({ minimo: 0, pmf: una.pmf }, 0.9)));
  return (
    <section className="seccion" id="proyecciones">
      <div className="encabezado">
        <h2>Todas las proyecciones</h2>
        <p className="suave">El color es su resultado típico; si pasa la línea, lo más probable es “más”. Las que dicen “solo modelo” no tienen precio de ninguna casa y son menos confiables.</p>
      </div>
      <SelectorEstadistica valor={estadistica} alCambiar={setEstadistica} />
      <div className="opciones" role="group" aria-label="Equipo">
        {[null, ...equipos].map((equipo) => (
          <button key={equipo?.id ?? 0} type="button" aria-pressed={equipoId === (equipo?.id ?? null)} onClick={() => setEquipoId(equipo?.id ?? null)}>{equipo?.nombre ?? "Los dos equipos"}</button>
        ))}
      </div>
      <ul className={estilos.lista}>
        {filas.map((una) => (
          <FilaProyeccion key={`${una.jugador.id}-${una.estadistica}`} proyeccion={una} tope={tope} titulo={una.jugador.nombre} equipo={equipos.find((equipo) => equipo.id === una.jugador.equipoId)} partido={{ inicio, enfrentamiento }} />
        ))}
      </ul>
    </section>
  );
}
