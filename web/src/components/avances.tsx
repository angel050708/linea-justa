"use client";

import { useEffect, useState } from "react";
import { tonoEquipo } from "@/lib/color";
import type { PartidoVivoDetalle } from "@/lib/contrato";
import { hora } from "@/lib/formato";
import { avanceDe, type Avance } from "@/lib/mias";
import { hayQueSeguir, momento, yaEmpezo } from "@/lib/vivo";
import type { PataGuardada } from "./boleto";
import estilos from "./avances.module.css";
import { Medida } from "./medida";

const CADA_MS = 15_000;
type Vivos = Record<number, PartidoVivoDetalle>;

/** Baja solo los partidos de tus jugadas que ya empezaron, y deja de pedir los que terminaron. */
export function usePartidos(patas: PataGuardada[]): Vivos {
  const [vivos, setVivos] = useState<Vivos>({});
  const ids = [...new Set(patas.map(({ pata }) => pata.partidoId))].sort((a, b) => a - b).join(",");
  useEffect(() => {
    if (!ids) return;
    let vigente = true;
    let ultimos: Vivos = {};
    const inicios = new Map(patas.map(({ pata, inicio }) => [pata.partidoId, inicio]));
    const pedir = async () => {
      if (document.visibilityState !== "visible") return;
      const pendientes = [...inicios].filter(([id, inicio]) => yaEmpezo(inicio) && (!ultimos[id] || hayQueSeguir([ultimos[id]])));
      const nuevos = await Promise.all(pendientes.map(async ([id]) => {
        const respuesta = await fetch(`/api/vivo/${id}`, { cache: "no-store" }).catch(() => null);
        return respuesta?.ok ? ((await respuesta.json().catch(() => null)) as PartidoVivoDetalle | null) : null;
      }));
      if (!vigente || !nuevos.some(Boolean)) return;
      ultimos = { ...ultimos, ...Object.fromEntries(nuevos.flatMap((uno) => (uno ? [[uno.partidoId, uno]] : []))) };
      setVivos(ultimos);
    };
    void pedir();
    const reloj = setInterval(pedir, CADA_MS);
    document.addEventListener("visibilitychange", pedir);
    return () => {
      vigente = false;
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", pedir);
    };
    // Las patas cambian de identidad en cada lectura; lo que importa es de qué partidos son.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);
  return vivos;
}

export interface FilaAvance {
  una: PataGuardada;
  partido: PartidoVivoDetalle | undefined;
  avance: Avance | null;
}
export const unir = (patas: PataGuardada[], vivos: Vivos): FilaAvance[] =>
  patas.map((una) => ({ una, partido: vivos[una.pata.partidoId], avance: vivos[una.pata.partidoId] ? avanceDe(una.pata, vivos[una.pata.partidoId]!) : null }));
export const contar = (filas: FilaAvance[], resultado: Avance["resultado"]) => filas.filter(({ avance }) => avance?.resultado === resultado).length;

export function ListaAvances({ filas }: { filas: FilaAvance[] }) {
  return (
    <ul className={estilos.lista}>
      {filas.map(({ una, partido, avance }) => {
        const suyo = partido && equipoDe(una, partido);
        return (
          <li key={`${una.pata.partidoId}-${una.pata.jugadorId}-${una.pata.mercado}-${una.pata.lado}`} className={estilos.mia}>
            <div><h3 translate="no">{una.sujeto}</h3><p className="suave">{una.apuesta}</p></div>
            <span className={`cartel ${estilos.actual}`}>{avance?.actual ?? "–"}</span>
            <span className={estilos.medida}><Medida alta lleno={avance?.lleno ?? 0} linea={avance?.linea ?? null} menos={avance?.menos} tono={suyo && tonoEquipo(suyo)} /></span>
            <p className={estilos.estado}>
              <b className={avance?.resultado === "gana" ? "bien" : avance?.resultado === "pierde" ? "mal" : undefined}>{avance?.texto ?? (partido?.estado === "programado" ? "Por empezar" : yaEmpezo(una.inicio) ? "Esperando el dato" : `Empieza ${hora(una.inicio)}`)}</b>
              <span className="suave">{partido && avance ? momento(partido) : una.enfrentamiento}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function equipoDe({ pata }: PataGuardada, partido: PartidoVivoDetalle) {
  if (pata.lado === "local" || pata.lado === "visita") return partido[pata.lado];
  const equipoId = partido.jugadores.find(({ jugador }) => jugador.id === pata.jugadorId)?.jugador.equipoId;
  return [partido.local, partido.visita].find(({ id }) => id === equipoId);
}
