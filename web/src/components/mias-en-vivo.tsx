"use client";

import Link from "next/link";
import { contar, ListaAvances, unir, usePartidos } from "./avances";
import estilos from "./avances.module.css";
import { useBoleto } from "./boleto";

/** El parlay que armaste en este teléfono, jugada por jugada, mientras se juega. */
export function MiasEnVivo({ partidoId, titulo = "Las tuyas", enlace = true }: { partidoId?: number; titulo?: string; enlace?: boolean }) {
  const { patas } = useBoleto();
  const suyas = partidoId === undefined ? patas : patas.filter(({ pata }) => pata.partidoId === partidoId);
  const filas = unir(suyas, usePartidos(suyas));
  if (!suyas.length) {
    if (partidoId !== undefined) return null;
    return (
      <section className="seccion">
        <h2>{titulo}</h2>
        <p className="suave">Toca el precio de una jugada y aquí la ves avanzar cuando empiece el partido.</p>
      </section>
    );
  }
  const [salieron, fallaron] = [contar(filas, "gana"), contar(filas, "pierde")];
  return (
    <section className="seccion">
      <div className={estilos.titulo}><h2>{titulo}</h2>{enlace && <Link className="enlace" href="/parlays">Tu parlay</Link>}</div>
      {patas.length > 1 && partidoId === undefined && salieron + fallaron > 0 && (
        <p role="status">{fallaron ? <b className="mal">{fallaron === 1 ? "Una falló" : `Fallaron ${fallaron}`}: junto ya no sale.</b> : <b className="bien">{salieron === 1 ? "Va 1" : `Van ${salieron}`} de {patas.length}.</b>}</p>
      )}
      <ListaAvances filas={filas} />
    </section>
  );
}
