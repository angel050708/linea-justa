import type { CSSProperties } from "react";
import estilos from "./medida.module.css";

interface Props {
  /** De 0 a 100. */
  lleno: number;
  linea: number | null;
  tono?: string | null;
  alta?: boolean;
  /** La línea es un límite, no una meta. */
  menos?: boolean;
  /** Punteada: es lo que se espera, no una meta. */
  espera?: boolean;
}

/** El dato siempre va escrito al lado: esto solo lo dibuja. */
export function Medida({ lleno, linea, tono, alta, menos, espera }: Props) {
  const estilo = { "--lleno": Math.max(0, Math.min(100, lleno)), "--linea": linea ?? 0, ...(tono && { "--tono": tono }) } as CSSProperties;
  return (
    <span className={estilos.medida} style={estilo} data-alta={alta || undefined} data-menos={menos || undefined} data-espera={espera || undefined} aria-hidden="true">
      <span className={estilos.riel}><i /></span>
      {linea !== null && <span className={estilos.linea} />}
    </span>
  );
}
