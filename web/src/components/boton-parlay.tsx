"use client";

import { MAXIMO_PATAS, useBoleto, type PataGuardada } from "./boleto";

/** `sujeto` distingue los botones entre sí cuando hay muchos seguidos. */
export function BotonParlay({ pata, sujeto }: { pata: PataGuardada; sujeto?: string }) {
  const { contiene, agregar, quitar, lleno } = useBoleto();
  const puesta = contiene(pata.pata);
  return (
    <button className="boton" data-suave type="button" disabled={lleno && !puesta} onClick={() => (puesta ? quitar(pata.pata) : agregar(pata))}>
      {puesta ? "Quitar del parlay" : lleno ? `Tu parlay ya tiene ${MAXIMO_PATAS}` : "Agregar al parlay"}
      {sujeto && <span className="solo-lector">: {sujeto}</span>}
    </button>
  );
}
