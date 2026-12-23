"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { tonoEquipo } from "@/lib/color";
import type { Equipo, Proyeccion } from "@/lib/contrato";
import { LLENADO_ESTADO, NOMBRE_ESTADO, NOMBRE_ESTADISTICA, NOMBRE_FACTOR } from "@/lib/etiquetas";
import { cambio, decimal, linea as textoLinea } from "@/lib/formato";
import { jugadaDeProyeccion } from "@/lib/jugadas";
import { cuantil } from "@/lib/probabilidad";
import { Balon } from "./cien-puntos";
import { Explorador } from "./explorador";
import estilos from "./fila-proyeccion.module.css";
import { Medida } from "./medida";
import { Siglas } from "./siglas";

interface Props {
  proyeccion: Proyeccion;
  /** Final de la escala que comparten todas las filas. */
  tope: number;
  titulo: string;
  equipo?: Equipo;
  /** El equipo del jugador cuando la fila no lo muestra. */
  suyo?: Equipo;
  partido: { inicio: string; enfrentamiento: string };
}

export function FilaProyeccion({ proyeccion, tope, titulo, equipo, suyo = equipo, partido }: Props) {
  const [abierta, setAbierta] = useState(false);
  const idPanel = useId();
  const { media, minutos, promedioTemporada, lineaReferencia, probMas, estadoJugador, jugador } = proyeccion;
  const mas = probMas >= 0.5;
  return (
    <li className={estilos.fila} data-abierta={abierta || undefined}>
      <button type="button" className={estilos.resumen} aria-expanded={abierta} aria-controls={idPanel} onClick={() => setAbierta(!abierta)}>
        <span className={estilos.quien}>
          {equipo && <Siglas equipo={equipo} />}
          <span>
            <b translate={equipo ? "no" : undefined}>{titulo}</b>
            <small>{estadoJugador !== "disponible" && <><Balon llenado={LLENADO_ESTADO[estadoJugador]} />{NOMBRE_ESTADO[estadoJugador]}, </>}{equipo ? `${decimal(minutos, 0)} min` : `Promedia ${decimal(promedioTemporada)}`}{!proyeccion.conMercado && ", solo modelo"}</small>
          </span>
        </span>
        <span className={estilos.media}><b className="num">{decimal(media)}</b></span>
        <Tipico proyeccion={proyeccion} tope={tope} tono={suyo && tonoEquipo(suyo)} />
        <span className={estilos.linea}>{mas ? "Más" : "Menos"} de {textoLinea(lineaReferencia)}: <b className="num">{Math.round((mas ? probMas : 1 - probMas) * 100)}{"\u00a0"}%</b></span>
      </button>
      <div id={idPanel} hidden={!abierta} className={estilos.panel}>
        {abierta && (
          <>
            <Contexto proyeccion={proyeccion} />
            <Explorador jugada={jugadaDeProyeccion(proyeccion, partido, suyo && { abrev: suyo.abrev, tono: tonoEquipo(suyo), dorsal: jugador.dorsal })} />
            {equipo && <Link className="enlace" href={`/jugadores/${jugador.id}`}>Ver temporada de <span translate="no">{jugador.nombre}</span></Link>}
          </>
        )}
      </div>
    </li>
  );
}

/** Con la mediana, el color pasa la línea justo cuando "más" es lo probable. */
function Tipico({ proyeccion: { pmf, lineaReferencia }, tope, tono }: Pick<Props, "proyeccion" | "tope"> & { tono?: string }) {
  const distribucion = { minimo: 0, pmf };
  const [bajo, medio, alto] = [0.1, 0.5, 0.9].map((nivel) => cuantil(distribucion, nivel)) as [number, number, number];
  return (
    <span className={estilos.tipico}>
      <Medida lleno={(medio / tope) * 100} linea={(lineaReferencia / tope) * 100} tono={tono} />
      <small>Casi siempre entre {bajo} y {alto}</small>
    </span>
  );
}

const difiere = (media: number, mediaModelo: number) => Math.abs(media - mediaModelo) >= Math.max(0.3, media * 0.03);

function Contexto({ proyeccion: { factores, promedioTemporada, promedio10, media, mediaModelo, conMercado, estadistica } }: Pick<Props, "proyeccion">) {
  return (
    <div className={estilos.contexto}>
      <p>
        Promedia <b className="num">{decimal(promedioTemporada)}</b> {NOMBRE_ESTADISTICA[estadistica]} en la temporada y <b className="num">{decimal(promedio10)}</b> en los últimos 10. Para este partido se esperan <b className="num">{decimal(media)}</b>{conMercado && difiere(media, mediaModelo) && <>; el modelo solo decía <b className="num">{decimal(mediaModelo)}</b></>}.{" "}
        {conMercado ? "Ya cuenta los precios del mercado." : "Nadie publica precio, así que sale solo del modelo. Tómalo como una idea: el modelo solo pierde contra el mercado."}
      </p>
      {factores.length > 0 && (
        <ul aria-label="Lo que ve el modelo">
          {factores.map((factor) => <li key={factor.clave}><b>{NOMBRE_FACTOR[factor.clave]}: <span className="num">{cambio(factor.efecto)}</span></b> {factor.texto}</li>)}
        </ul>
      )}
    </div>
  );
}
