import type { DefensaPosicion } from "@/lib/contrato";
import { cambio, decimal } from "@/lib/formato";
import estilos from "./celda-defensa.module.css";

const TOPE = 0.12;

/** Naranja: concede más que la liga. Azul: concede menos. El signo y el número dicen lo mismo sin color. */
export function CeldaDefensa({ celda, conValor = false }: { celda: DefensaPosicion | undefined; conValor?: boolean }) {
  if (!celda) return <td className={estilos.celda}><span className="suave">—</span></td>;
  const fuerza = Math.min(1, Math.abs(celda.indice - 1) / TOPE);
  return (
    <td className={estilos.celda} data-sentido={celda.indice >= 1 ? "mas" : "menos"} style={{ "--fuerza": `${Math.round(fuerza * 62)}%` } as React.CSSProperties}>
      <span className="num">{cambio(celda.indice)}</span>
      {conValor && <small>{decimal(celda.concede)}</small>}
    </td>
  );
}

export const COLUMNAS_DEFENSA = [
  ["pts", "Puntos"], ["fg3", "Triples"], ["reb", "Rebotes"], ["ast", "Asist."], ["stl", "Robos"], ["blk", "Tapones"],
] as const satisfies readonly (readonly [DefensaPosicion["estadistica"], string])[];
