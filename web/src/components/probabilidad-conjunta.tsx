import { decimal, unaDeCada } from "@/lib/formato";
import { Medida } from "./medida";
import estilos from "./probabilidad-conjunta.module.css";

interface Props {
  conjunta: number;
  independiente: number;
  minima: number;
  /** Lo que paga de verdad, si se conoce. */
  paga?: number | null;
}

/** El color es cuánto sale; la línea, cuánto tendría que salir para no perder con lo que paga. */
export function ProbabilidadConjunta({ conjunta, independiente, minima, paga }: Props) {
  const deCien = conjunta * 100;
  const lectura = leer(conjunta, independiente);
  return (
    <div className={estilos.conjunta}>
      <p className={estilos.titular}><b>{unaDeCada(conjunta)}</b> {deCien > 40 ? "salen completos" : `sale completo (${deCien >= 1 ? Math.round(deCien) : decimal(deCien)} de cada 100)`}</p>
      <Medida alta lleno={deCien} linea={100 / (paga ?? minima)} />
      {lectura && <p className={estilos.lectura}>{lectura}</p>}
    </div>
  );
}

const SE_NOTA = 0.004;

function leer(conjunta: number, independiente: number): string | null {
  if (Math.abs(conjunta - independiente) < SE_NOTA) return null;
  const [antes, despues] = [decimal(independiente * 100), decimal(conjunta * 100)];
  return conjunta > independiente
    ? `Las jugadas se ayudan: de ${antes} por separado suben a ${despues} de cada 100.`
    : `Las jugadas se estorban: de ${antes} por separado bajan a ${despues} de cada 100.`;
}
