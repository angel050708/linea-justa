"use client";

import type { Parlay } from "@/lib/contrato";
import { PERFIL_PARLAY } from "@/lib/etiquetas";
import { nombreCasa } from "@/lib/cuotas";
import { cuota, mayuscula, plural } from "@/lib/formato";
import { pataDe, type JugadaPick } from "@/lib/jugadas";
import { contar, unir, usePartidos, type FilaAvance } from "./avances";
import { Boleta } from "./boleta";
import boletas from "./boleta.module.css";
import { useBoleto, type PataGuardada } from "./boleto";

const guardable = ({ pick, jugada, apuesta, enfrentamiento, equipo }: JugadaPick): PataGuardada[] =>
  jugada && pick.resultado === "pendiente"
    ? [{ pata: pataDe(jugada, jugada.umbral, jugada.sentido), sujeto: jugada.sujeto, apuesta, enfrentamiento, inicio: pick.inicio, prob: pick.probFinal, cuota: pick.cuota ?? undefined, equipo }]
    : [];

interface Preparado {
  parlay: Parlay;
  patas: JugadaPick[];
}

const aSeguir = ({ pick: { partidoId, jugador, mercado, lado, linea, inicio, probFinal }, apuesta, enfrentamiento, equipo }: JugadaPick): PataGuardada => ({
  pata: { partidoId, jugadorId: jugador?.id ?? null, mercado, lado, linea }, sujeto: jugador?.nombre ?? enfrentamiento, apuesta, enfrentamiento, inicio, prob: probFinal, equipo,
});

/** Los propuestos del día. Los que ya se juegan muestran cómo van. */
export function ParlaysDelDia({ parlays }: { parlays: Preparado[] }) {
  const pendientes = parlays.filter(({ parlay }) => parlay.resultado === "pendiente").flatMap(({ patas }) => patas.map(aSeguir));
  const vivos = usePartidos(pendientes);
  return <div className={boletas.boletas}>{parlays.map((uno) => <ParlayDelDia key={uno.parlay.id} {...uno} filas={unir(uno.patas.map(aSeguir), vivos)} />)}</div>;
}

function comoVa(filas: FilaAvance[]): string {
  if (contar(filas, "pierde")) return "Una falló: ya no sale.";
  const salieron = contar(filas, "gana");
  return salieron === filas.length ? "Salieron todas." : `${salieron === 1 ? "Va" : "Van"} ${salieron} de ${filas.length}.`;
}

function ParlayDelDia({ parlay, patas, filas }: Preparado & { filas: FilaAvance[] }) {
  const { agregar, vaciar } = useBoleto();
  const perfil = PERFIL_PARLAY[parlay.perfil];
  const copiables = patas.flatMap(guardable);
  const copiar = () => {
    vaciar();
    copiables.forEach(agregar);
    document.getElementById("mi-parlay")?.scrollIntoView();
  };
  const empezado = patas.some((pata) => pata.empezado);
  const cuantas = plural(patas.length, "jugada", "jugadas");
  const detalle = [parlay.perfil === "por_cuota" ? `${mayuscula(cuantas)}.` : `${perfil.nombre}, ${cuantas}. ${perfil.idea}`, parlay.cuota !== null && (parlay.casa ? `Todo en ${nombreCasa(parlay.casa)}.` : "Con el mejor precio de cada jugada.")].filter(Boolean).join(" ");
  return (
    <Boleta
      titulo={parlay.nombre} detalle={detalle} conjunta={parlay.probConjunta} independiente={parlay.probIndependiente} justa={parlay.cuotaJusta} minima={parlay.cuotaMinima}
      paga={parlay.cuota} ev={parlay.ev} resultado={parlay.resultado} enJuego={empezado && <b>{comoVa(filas)}</b>}
      peldanos={patas.map(({ pick, apuesta, enfrentamiento, equipo }, i) => ({
        clave: String(pick.id), sujeto: pick.jugador?.nombre ?? enfrentamiento, apuesta, detalle: pick.jugador ? enfrentamiento : undefined, prob: pick.probFinal, equipo, resultado: pick.resultado, avance: filas[i]?.avance,
        lado: pick.cuota !== null && <b className="cartel" style={{ fontSize: "1.5rem" }}>{cuota(pick.cuota)}</b>,
      }))}
    >
      {!empezado && copiables.length === patas.length && <button type="button" className="boton" data-suave onClick={copiar}>Usar como base del mío</button>}
    </Boleta>
  );
}
