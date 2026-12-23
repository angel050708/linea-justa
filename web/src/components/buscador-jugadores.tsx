"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { JugadorBreve } from "@/lib/contrato";
import { NOMBRE_POSICION } from "@/lib/etiquetas";
import { plural } from "@/lib/formato";
import estilos from "./buscador-jugadores.module.css";
import { enviar } from "./enviar";

type Busqueda = { texto: string; jugadores: JugadorBreve[]; error?: string };
const ESPERA_MS = 220;

export function BuscadorJugadores({ siglas }: { siglas: Record<number, string> }) {
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState<Busqueda | null>(null);
  const limpio = texto.trim();
  const suficiente = limpio.length >= 2;

  useEffect(() => {
    if (!suficiente) return;
    const control = new AbortController();
    const espera = setTimeout(async () => {
      try {
        const jugadores = await enviar<JugadorBreve[]>(`/api/jugadores?${new URLSearchParams({ buscar: limpio })}`, undefined, control.signal);
        setBusqueda({ texto: limpio, jugadores });
      } catch (error) {
        if (!control.signal.aborted) setBusqueda({ texto: limpio, jugadores: [], error: error instanceof Error ? error.message : "No se pudo buscar." });
      }
    }, ESPERA_MS);
    return () => {
      clearTimeout(espera);
      control.abort();
    };
  }, [limpio, suficiente]);

  const resultado = suficiente ? busqueda : null;
  return (
    <div className={estilos.buscador}>
      <label>
        <span className="solo-lector">Buscar por nombre</span>
        <input className={estilos.campo} type="search" placeholder="Busca un jugador" maxLength={40} autoComplete="off" spellCheck={false} value={texto} onChange={(evento) => setTexto(evento.target.value)} />
      </label>
      <p role="status" className="nota">{describir(resultado)}</p>
      {resultado && resultado.jugadores.length > 0 && (
        <ul>
          {resultado.jugadores.map((jugador) => (
            <li key={jugador.id}><Link href={`/jugadores/${jugador.id}`}><b translate="no">{jugador.nombre}</b><span>{siglas[jugador.equipoId]} {NOMBRE_POSICION[jugador.posicion]}</span></Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function describir(resultado: Busqueda | null): string {
  if (!resultado) return "Con dos letras basta.";
  if (resultado.error) return resultado.error;
  return resultado.jugadores.length ? plural(resultado.jugadores.length, "jugador", "jugadores") : `Nadie se llama “${resultado.texto}”. Prueba solo con el apellido.`;
}
