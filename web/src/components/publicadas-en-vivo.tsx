"use client";

import { contar, ListaAvances, unir, usePartidos } from "./avances";
import estilos from "./avances.module.css";
import type { PataGuardada } from "./boleto";

/** Los picks publicados de los partidos que ya empezaron: los que salen y los que fallan, a la vista. */
export function PublicadasEnVivo({ patas }: { patas: PataGuardada[] }) {
  const filas = unir(patas, usePartidos(patas));
  const [salieron, fallaron] = [contar(filas, "gana"), contar(filas, "pierde")];
  return (
    <section className={`seccion ${estilos.ancha}`}>
      <div className={estilos.titulo}>
        <h2>Cómo van las de hoy</h2>
        <p role="status"><b className="bien">Salieron {salieron}</b>, <b className="mal">fallaron {fallaron}</b> de {patas.length}</p>
      </div>
      <ListaAvances filas={filas} />
    </section>
  );
}
