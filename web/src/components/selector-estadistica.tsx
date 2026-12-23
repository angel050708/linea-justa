"use client";

import type { Estadistica } from "@/lib/contrato";
import { CORTO_ESTADISTICA, ESTADISTICAS } from "@/lib/etiquetas";

interface Props<E extends Estadistica> {
  valor: E;
  alCambiar: (valor: E) => void;
  opciones?: readonly E[];
}

export function SelectorEstadistica<E extends Estadistica = Estadistica>({ valor, alCambiar, opciones = ESTADISTICAS as unknown as readonly E[] }: Props<E>) {
  return (
    <div className="opciones" role="group" aria-label="Estadística">
      {opciones.map((clave) => <button key={clave} type="button" aria-pressed={clave === valor} onClick={() => alCambiar(clave)}>{CORTO_ESTADISTICA[clave]}</button>)}
    </div>
  );
}
