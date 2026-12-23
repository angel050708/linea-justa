"use client";

import { MAXIMO_PATAS, useBoleto, type PataGuardada } from "./boleto";
import estilos from "./boton-precio.module.css";

/** El precio es el botón: tocarlo mete la jugada en tu parlay. */
export function BotonPrecio({ pata, precio, cerrada = false }: { pata: PataGuardada; precio: string; cerrada?: boolean }) {
  const { contiene, agregar, quitar, lleno } = useBoleto();
  const puesta = contiene(pata.pata);
  if (cerrada && !puesta) return <span className={estilos.precio} data-cerrada title="El partido ya empezó">{precio}</span>;
  return (
    <button
      type="button" className={estilos.precio} data-puesta={puesta || undefined} disabled={lleno && !puesta} title={lleno && !puesta ? `Tu parlay ya tiene ${MAXIMO_PATAS}` : undefined}
      onClick={() => (puesta ? quitar(pata.pata) : agregar(pata))}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d={puesta ? "m2 8.5 4 4L14 4" : "M8 2v12M2 8h12"} /></svg>
      <span aria-hidden="true">{precio}</span>
      <span className="solo-lector">{puesta ? "Quitar del parlay" : "Agregar al parlay"}: {pata.sujeto}, {pata.apuesta}, a {precio}</span>
    </button>
  );
}
