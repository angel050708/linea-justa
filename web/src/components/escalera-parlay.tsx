import type { ReactNode } from "react";
import type { Resultado } from "@/lib/contrato";
import { NOMBRE_RESULTADO } from "@/lib/etiquetas";
import type { Ficha as DatosFicha } from "@/lib/jugadas";
import type { Avance } from "@/lib/mias";
import estilos from "./escalera-parlay.module.css";
import { Ficha } from "./ficha";
import { Medida } from "./medida";

export interface Peldano {
  clave: string;
  sujeto: string;
  apuesta: string;
  detalle?: string;
  prob: number;
  equipo?: DatosFicha | null;
  resultado?: Resultado;
  /** Cómo va, si su partido ya empezó. */
  avance?: Avance | null;
  /** Lo que va a la derecha: el precio, o quitarla. */
  lado?: ReactNode;
}

/** Cada jugada achica el color: por eso un parlay largo casi nunca sale. */
export function EscaleraParlay({ peldanos, conjunta }: { peldanos: Peldano[]; conjunta: number | null }) {
  const separadas = peldanos.map((_, i) => peldanos.slice(0, i + 1).reduce((junto, { prob }) => junto * prob, 1));
  return (
    <ol className={estilos.escalera}>
      {peldanos.map(({ clave, sujeto, apuesta, detalle, equipo, resultado, avance, lado }, i) => {
        // El último peldaño es el parlay completo: ahí sí cuenta que unas jugadas ayuden o estorben a otras.
        const quedan = i === peldanos.length - 1 && conjunta !== null ? conjunta : separadas[i]!;
        const cerrada = resultado && resultado !== "pendiente";
        return (
          <li key={clave}>
            <Ficha equipo={equipo} sinEquipo="NBA" />
            <span className={estilos.jugada}><b translate="no">{sujeto}</b><span>{apuesta}</span>{detalle && <small>{detalle}</small>}</span>
            {avance && !cerrada ? <span className={`cartel ${estilos.lleva}`}>{avance.actual}</span> : lado}
            <span className={estilos.queda}>
              {avance && !cerrada ? <Medida lleno={avance.lleno} linea={avance.linea} menos={avance.menos} tono={equipo?.tono} /> : <Medida lleno={quedan * 100} linea={null} tono={equipo?.tono} />}
              {avance && !cerrada
                ? <b className={avance.resultado === "gana" ? "bien" : avance.resultado === "pierde" ? "mal" : undefined}>{avance.texto}</b>
                : cerrada
                ? <b className={resultado === "gana" ? "bien" : resultado === "pierde" ? "mal" : undefined}>{NOMBRE_RESULTADO[resultado]}</b>
                : <span>{i === 0 ? "Sale" : "Quedan"} {quedan >= 0.01 ? Math.round(quedan * 100) : "menos de 1"} de 100</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
