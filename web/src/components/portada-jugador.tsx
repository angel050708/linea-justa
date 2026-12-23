"use client";

import type { CSSProperties, ReactNode } from "react";
import { tonoEquipo } from "@/lib/color";
import type { Equipo, JugadorBreve, JugadorVivo, PartidoVivoDetalle, PromediosJugador } from "@/lib/contrato";
import { decimal, entero } from "@/lib/formato";
import { enJuego, hayQueSeguir, momento } from "@/lib/vivo";
import { Cifra } from "./cifra";
import estilos from "./portada-jugador.module.css";
import { useVivo } from "./usar-vivo";

interface Props {
  jugador: JugadorBreve;
  equipo: Equipo;
  posicion: string;
  temporada: PromediosJugador;
  /** Su partido de hoy, si ya empezó. */
  vivo: PartidoVivoDetalle | null;
  children?: ReactNode;
}

export function PortadaJugador({ vivo, ...resto }: Props) {
  return vivo ? <EnVivo {...resto} inicial={vivo} /> : <Portada {...resto} suyo={null} />;
}

function EnVivo({ inicial, ...resto }: Omit<Props, "vivo"> & { inicial: PartidoVivoDetalle }) {
  const partido = useVivo(inicial, `/api/vivo/${inicial.partidoId}`, (uno) => hayQueSeguir([uno]));
  const suyo = partido.jugadores.find((uno) => uno.jugador.id === resto.jugador.id);
  return <Portada {...resto} suyo={suyo && suyo.min > 0 ? { ...suyo, partido } : null} />;
}

function Portada({ jugador, equipo, posicion, temporada, suyo, children }: Omit<Props, "vivo"> & { suyo: (JugadorVivo & { partido: PartidoVivoDetalle }) | null }) {
  const [nombre, ...apellidos] = jugador.nombre.split(" ");
  const tono = { "--tono": tonoEquipo(equipo) } as CSSProperties;
  const final = suyo && enJuego(suyo.partido) ? suyo.proyeccion : null;
  const numeros = [["pts", "puntos"], ["reb", "rebotes"], ["ast", "asistencias"]] as const;
  return (
    <header className={estilos.portada} style={tono}>
      <span className={estilos.gigante} translate="no" aria-hidden="true">{jugador.dorsal ?? equipo.abrev}</span>
      <div className={estilos.quien}>
        <div className={estilos.estado}><span>{posicion} de <span translate="no">{equipo.nombre}</span></span>{children}</div>
        <h1 translate="no">{nombre} {apellidos.length > 0 && <span>{apellidos.join(" ")}</span>}</h1>
      </div>
      <div className={estilos.datos}>
        <p><b>{suyo ? `Esta noche, ${momento(suyo.partido).toLowerCase()}` : "Por partido, esta temporada"}</b></p>
        <dl>
          {numeros.map(([clave, texto]) => (
            <div key={clave}>
              <dt>{texto}</dt>
              <dd className="cartel">{suyo ? <><Cifra valor={suyo[clave]} /><span className="solo-lector">{suyo[clave]}</span></> : decimal(temporada[clave])}</dd>
            </div>
          ))}
        </dl>
        {suyo && <p>{final && `Acabaría con unos ${entero(final.pts)} puntos. `}Tiros {suyo.tirosMetidos} de {suyo.tirosIntentados}, {entero(suyo.min)} minutos, {suyo.faltas} {suyo.faltas === 1 ? "falta" : "faltas"}.</p>}
      </div>
    </header>
  );
}
