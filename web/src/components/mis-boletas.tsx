"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Boleta, Equipo, JugadaSeguida, Seguidas } from "@/lib/contrato";
import { cuota, hora, plural, unaDeCada } from "@/lib/formato";
import { describirApuesta } from "@/lib/jugadas";
import { avanceDeSeguida } from "@/lib/mias";
import { momento, yaEmpezo } from "@/lib/vivo";
import avances from "./avances.module.css";
import { enviar } from "./enviar";
import { Medida } from "./medida";
import estilos from "./mis-boletas.module.css";

const CADA_MS = 15_000;
export type Tonos = Record<Equipo["id"], { tono: string }>;

const pendiente = (jugada: JugadaSeguida) => jugada.resultado === "pendiente" && yaEmpezo(jugada.inicio);

const ANTES_MS = 5 * 60_000;
/** Está en juego o a punto: lo de mañana no se pregunta cada 15 segundos. */
const porCambiar = ({ resultado, inicio }: JugadaSeguida) => resultado === "pendiente" && Date.parse(inicio) - ANTES_MS <= Date.now();

/** Lo que sigues en tu cuenta. Se vuelve a pedir solo mientras algo se esté jugando. */
function useSeguidas(inicial: Seguidas | null) {
  const [seguidas, setSeguidas] = useState(inicial);
  const ultimas = useRef(seguidas);
  useEffect(() => {
    ultimas.current = seguidas;
  }, [seguidas]);
  const pedir = useCallback(async () => {
    if (document.visibilityState !== "visible" || (ultimas.current && !ultimas.current.boletas.some(({ jugadas }) => jugadas.some(porCambiar)))) return;
    const nuevas = await enviar<Seguidas>("/api/seguidas").catch(() => null);
    if (nuevas) setSeguidas(nuevas);
  }, []);
  const vacia = seguidas === null;
  const activa = vacia || seguidas.boletas.some(({ jugadas }) => jugadas.some((una) => una.resultado === "pendiente"));
  useEffect(() => {
    if (!activa) return;
    const primera = vacia ? setTimeout(pedir, 0) : undefined;
    const reloj = setInterval(pedir, CADA_MS);
    document.addEventListener("visibilitychange", pedir);
    return () => {
      clearTimeout(primera);
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", pedir);
    };
  }, [activa, vacia, pedir]);
  return { seguidas, setSeguidas };
}

function Jugada({ jugada, tonos }: { jugada: JugadaSeguida; tonos: Tonos }) {
  const [visita = "la visita", local = "el local"] = jugada.enfrentamiento.split(/\s+@\s+/);
  const avance = avanceDeSeguida(jugada);
  return (
    <li className={avances.mia}>
      <div><h3 translate="no">{jugada.jugador?.nombre ?? `${visita} en ${local}`}</h3><p className="suave">{describirApuesta(jugada, { local, visita })}</p></div>
      <span className={`cartel ${avances.actual}`}>{avance?.actual ?? "–"}</span>
      <span className={avances.medida}><Medida alta lleno={avance?.lleno ?? 0} linea={avance?.linea ?? null} menos={avance?.menos} tono={jugada.equipoId === null ? null : tonos[jugada.equipoId]?.tono} /></span>
      <p className={avances.estado}>
        <b className={avance?.resultado === "gana" ? "bien" : avance?.resultado === "pierde" ? "mal" : undefined}>{avance?.texto ?? (jugada.estado === "final" ? "Esperando el dato oficial" : jugada.estado !== "programado" ? "Todavía no entra" : yaEmpezo(jugada.inicio) ? "Por empezar" : `Empieza ${hora(jugada.inicio)}`)}</b>
        <span className="suave">{jugada.probAhora !== null && jugada.resultado === "pendiente" && avance ? `Sale ${Math.round(jugada.probAhora * 100)} de 100, ` : ""}{avance ? momento(jugada).toLowerCase() : `${visita} en ${local}`}</span>
      </p>
    </li>
  );
}

const llave = (una: JugadaSeguida, i: number) => `${una.partidoId}-${una.jugador?.id}-${una.mercado}-${i}`;

function comoVa({ resultado, jugadas, probAhora }: Boleta): { texto: string; tono?: string } {
  if (resultado === "gana") return { texto: jugadas.length === 1 ? "Salió." : jugadas.some((una) => una.resultado === "nula") ? "Salieron todas las que contaban." : "Salieron todas.", tono: "bien" };
  if (resultado === "pierde" || jugadas.some((una) => una.resultado === "pierde")) return { texto: jugadas.length > 1 ? "Una falló: ya no sale." : "No salió.", tono: "mal" };
  if (resultado === "nula") return { texto: "Se devuelve." };
  const salieron = jugadas.filter((una) => una.resultado === "gana").length;
  const ahora = probAhora !== null && jugadas.some(pendiente) ? ` Ahora sale ${unaDeCada(probAhora)}.` : "";
  return { texto: jugadas.length > 1 ? `${salieron === 1 ? "Va" : "Van"} ${salieron} de ${jugadas.length}.${ahora}` : `En juego o por jugarse.${ahora}` };
}

export function MisBoletas({ inicial, tonos }: { inicial: Seguidas; tonos: Tonos }) {
  const { seguidas, setSeguidas } = useSeguidas(inicial);
  const [error, setError] = useState<string | null>(null);
  const { boletas, maximo } = seguidas ?? inicial;
  const abiertas = boletas.filter(({ resultado }) => resultado === "pendiente").length;
  async function quitar(id: number) {
    setError(null);
    try {
      await enviar(`/api/seguidas/${id}`, undefined, undefined, "DELETE");
      setSeguidas({ boletas: boletas.filter((una) => una.id !== id), maximo });
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo quitar.");
    }
  }
  return (
    <>
      <p className="suave" role="status">{boletas.length ? (maximo === null ? `Sigues ${plural(abiertas, "boleta abierta", "boletas abiertas")}.` : abiertas > maximo ? `Sigues ${abiertas}. En el plan gratis podrás agregar otra cuando queden menos de ${maximo}.` : `Sigues ${abiertas} de las ${maximo} boletas del plan gratis.`) : "No sigues ninguna. Toca el precio de una jugada, arma tu parlay y dale a “Seguir en vivo”."}</p>
      {error && <p role="alert">{error}</p>}
      {!boletas.length && <Link className="boton" href="/picks" style={{ justifySelf: "start" }}>Ver las jugadas de hoy</Link>}
      <div className={estilos.boletas}>
        {boletas.map((boleta) => {
          const { texto, tono } = comoVa(boleta);
          return (
            <article key={boleta.id} className={estilos.boleta}>
              <header>
                <div><h2>{boleta.nombre ?? (boleta.jugadas.length > 1 ? `Parlay de ${boleta.jugadas.length}` : "Jugada suelta")}</h2><p className={tono ?? "suave"}>{texto}</p></div>
                <p className={estilos.paga}><span>Paga</span><b>{cuota(boleta.cuota)}</b></p>
              </header>
              <ul>{boleta.jugadas.map((una, i) => <Jugada key={llave(una, i)} jugada={una} tonos={tonos} />)}</ul>
              <footer className={estilos.pie}><span className="suave">Al empezar salía {unaDeCada(boleta.probInicial)}</span><button type="button" className={estilos.quitar} onClick={() => quitar(boleta.id)}>Dejar de seguir</button></footer>
            </article>
          );
        })}
      </div>
      {maximo !== null && boletas.length > 0 && <p>Con Pro ves la probabilidad de cada una mientras juegan. <Link className="enlace" href="/cuenta">Ver Pro</Link></p>}
    </>
  );
}

const A_LA_VISTA = 4;

/** Resumen de tus jugadas para Hoy y para un partido. */
export function LasTuyas({ tonos, partidoId, titulo = "Las tuyas" }: { tonos: Tonos; partidoId?: number; titulo?: string }) {
  const { seguidas } = useSeguidas(null);
  const jugadas = (seguidas?.boletas ?? []).flatMap((boleta) => boleta.jugadas.map((jugada, i) => ({ clave: `${boleta.id}-${llave(jugada, i)}`, jugada, abierta: boleta.resultado === "pendiente" })))
    .filter(({ jugada, abierta }) => (partidoId === undefined ? abierta : jugada.partidoId === partidoId));
  if (!jugadas.length && (partidoId !== undefined || seguidas === null)) return null;
  return (
    <section className="seccion">
      <div className={estilos.titulo}><h2>{titulo}</h2><Link className="enlace" href="/mias">Ver todas</Link></div>
      {!jugadas.length && <p className="suave">Toca el precio de una jugada y dale a “Seguir en vivo”: aquí la ves avanzar.</p>}
      <ul>{jugadas.slice(0, partidoId === undefined ? A_LA_VISTA : undefined).map(({ clave, jugada }) => <Jugada key={clave} jugada={jugada} tonos={tonos} />)}</ul>
    </section>
  );
}
