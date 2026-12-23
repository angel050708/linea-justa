"use client";

import type { ReactNode } from "react";
import type { PartidoResumen, PartidoVivo, Vivo } from "@/lib/contrato";
import { hora } from "@/lib/formato";
import { esperado } from "@/lib/jugadas";
import { enJuego, hayQueSeguir, momentoCorto, yaEmpezo } from "@/lib/vivo";
import { Franja } from "./franja";
import estilos from "./muro.module.css";
import { useVivo } from "./usar-vivo";

const VACIO: Vivo = { fecha: "", actualizado: null, partidos: [] };

/** Los partidos del día. Uno que empieza o termina con la página abierta cambia de lugar solo. */
export function Muro({ partidos, inicial, children }: { partidos: PartidoResumen[]; inicial: Vivo | null; children?: ReactNode }) {
  const vivo = useVivo(inicial ?? VACIO, `/api/vivo?fecha=${inicial?.fecha}`, (uno) => hayQueSeguir(uno.partidos));
  const juntos = partidos.map((partido) => ({ partido, ahora: vivo.partidos.find((uno) => uno.partidoId === partido.id) }));
  const jugandose = juntos.filter(({ ahora }) => ahora && enJuego(ahora));
  const resto = juntos.filter(({ ahora }) => !(ahora && enJuego(ahora)));
  return (
    <section aria-label="Partidos">
      {jugandose.length > 0 && <ul className={estilos.muro}>{jugandose.map(({ partido, ahora }) => <EnJuego key={partido.id} ahora={ahora!} />)}</ul>}
      {children}
      {resto.length > 0 && <ul className={estilos.muro}>{resto.map(({ partido, ahora }) => <li key={partido.id}><Quieto partido={partido} ahora={ahora} /></li>)}</ul>}
    </section>
  );
}

function EnJuego({ ahora }: { ahora: PartidoVivo }) {
  const { partidoId, visita, local, marcador, probLocal, posesion, ultimaJugada, atrasado } = ahora;
  return (
    <li data-partido={partidoId}>
      <Franja href={`/partidos/${partidoId}`} estado="en_vivo" momento={momentoCorto(ahora)} {...{ visita, local, marcador, probLocal, posesion }} />
      <p className={estilos.pasa}><span>{ultimaJugada}</span>{atrasado && <b>Dato atrasado</b>}</p>
      {marcador && <p className="solo-lector" aria-live="polite" aria-atomic="true">{visita.nombre} {marcador.visita}, {local.nombre} {marcador.local}</p>}
    </li>
  );
}

function Quieto({ partido, ahora }: { partido: PartidoResumen; ahora: PartidoVivo | undefined }) {
  const { id, visita, local, proyeccion } = partido;
  const marcador = ahora?.marcador ?? partido.marcador;
  const final = (ahora?.estado === "final" || partido.estado === "final") && marcador !== null;
  return (
    <Franja
      href={`/partidos/${id}`} visita={visita} local={local} marcador={marcador} estado={final ? "final" : "programado"}
      momento={final ? "Final" : !yaEmpezo(partido.inicio) ? hora(partido.inicio) : ahora ? "Por empezar" : "Ya empezó"} probLocal={proyeccion && esperado(proyeccion).probLocal}
    />
  );
}
