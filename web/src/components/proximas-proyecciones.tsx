"use client";

import type { Equipo, Proyeccion } from "@/lib/contrato";
import { CORTO_ESTADISTICA, ESTADISTICAS } from "@/lib/etiquetas";
import { hora } from "@/lib/formato";
import { cuantil } from "@/lib/probabilidad";
import { FilaProyeccion } from "./fila-proyeccion";
import estilos from "./fila-proyeccion.module.css";

type Agenda = Record<number, { inicio: string; enfrentamiento: string }>;

export function ProximasProyecciones({ proximas, agenda, equipo }: { proximas: Proyeccion[]; agenda: Agenda; equipo: Equipo }) {
  if (!proximas.length) return <p className="suave">No tiene proyección en la próxima jornada. Puede que su equipo descanse, que esté fuera o que el modelo aún no haya corrido.</p>;
  const partidos = Map.groupBy(proximas, (una) => una.partidoId);
  return [...partidos].map(([id, filas]) => {
    const partido = agenda[id];
    if (!partido) return null;
    const ordenadas = [...filas].sort((a, b) => ESTADISTICAS.indexOf(a.estadistica) - ESTADISTICAS.indexOf(b.estadistica));
    const tope = Math.max(1, ...filas.map((una) => cuantil({ minimo: 0, pmf: una.pmf }, 0.9)));
    return (
      <div key={id}>
        <p className="suave" style={{ paddingBottom: "0.75rem" }}>{partido.enfrentamiento}, {hora(partido.inicio)} El color es su resultado típico; si pasa la línea, lo más probable es “más”. Abre una para moverla.</p>
        <ul className={estilos.lista}>{ordenadas.map((una) => <FilaProyeccion key={una.estadistica} proyeccion={una} tope={tope} titulo={CORTO_ESTADISTICA[una.estadistica]} suyo={equipo} partido={partido} />)}</ul>
      </div>
    );
  });
}
