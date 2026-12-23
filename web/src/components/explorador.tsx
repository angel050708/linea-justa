"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";
import { columnas } from "@/lib/columnas";
import { NOMBRE_ESTADISTICA, esEstadistica } from "@/lib/etiquetas";
import { conSigno, cuotaMinimaTexto, hora } from "@/lib/formato";
import { describirApuesta, pataDe, type Jugada } from "@/lib/jugadas";
import { cuotaJusta, cuotaMinima, leerCuota, repartir, type Sentido } from "@/lib/probabilidad";
import { BotonParlay } from "./boton-parlay";
import { Cancha } from "./cancha";
import { Compartir } from "./compartir";
import estilos from "./explorador.module.css";
import { Resultado } from "./resultado";

interface Props {
  jugada: Jugada;
  evMinimo?: number;
  cuotaInicial?: number | null;
  /** El titular del día va más grande que los que se abren dentro de una lista. */
  principal?: boolean;
  /** Por qué está arriba hoy. */
  nota?: string;
}

export function Explorador({ jugada, evMinimo, cuotaInicial, principal = false, nota }: Props) {
  const id = useId();
  const [umbral, setUmbral] = useState(jugada.umbral);
  const [sentido, setSentido] = useState<Sentido>(jugada.sentido);
  const [textoCuota, setTextoCuota] = useState(cuotaInicial ? cuotaInicial.toFixed(2) : "");

  const { distribucion, mercado, rivales } = jugada;
  const tablero = useMemo(() => columnas(distribucion, jugada.umbral), [distribucion, jugada.umbral]);
  const reparto = useMemo(() => repartir(distribucion, umbral, sentido), [distribucion, umbral, sentido]);
  const deEquipo = mercado === "ganador" || mercado === "handicap";
  const lineaFija = mercado === "ganador";
  const pata = pataDe(jugada, umbral, sentido);
  const apuesta = describirApuesta(pata, rivales);
  const minima = cuotaMinima(reparto, evMinimo);
  const minimo = Math.max(tablero.desde, deEquipo ? -Infinity : distribucion.minimo + 0.5);
  const acotar = (valor: number) => setUmbral(Math.min(tablero.hasta, Math.max(minimo, valor)));

  return (
    <section className={estilos.explorador} data-principal={principal || undefined} aria-labelledby={id} style={jugada.equipo ? { "--tono": jugada.equipo.tono } as CSSProperties : undefined}>
      <header className={estilos.frase}>
        <p className={estilos.sujeto}>
          <strong translate="no">{jugada.sujeto}</strong>
          <span>{jugada.sujeto === jugada.enfrentamiento ? hora(jugada.inicio) : `${jugada.enfrentamiento}, ${hora(jugada.inicio)}`}</span>
        </p>
        <h3 id={id} className={estilos.apuesta}>{apuesta}</h3>
        <p className={estilos.condicion}>{minima ? <>si pagan <b>{cuotaMinimaTexto(minima)}</b> o más</> : "no gana en ningún caso"}</p>
        {nota && <p className={estilos.nota}>{nota}</p>}
      </header>

      <div className={estilos.piso}>
        <Cancha
          tablero={tablero} umbral={umbral} sentido={sentido} minimo={minimo} maximo={tablero.hasta}
          etiqueta={deEquipo ? describirApuesta(pata, rivales) : String(umbral)}
          descripcion={`${apuesta}: gana ${Math.round(reparto.gana * 100)} de cada 100`}
          eje={mercado === "total" ? "Puntos entre los dos equipos" : deEquipo ? `Diferencia a favor de ${rivales.local}` : `${esEstadistica(mercado) ? NOMBRE_ESTADISTICA[mercado] : ""} en el partido`}
          formatoEje={deEquipo ? (valor) => conSigno(valor, 0) : String}
          alMover={lineaFija ? undefined : setUmbral}
        />
      </div>

      <div className={estilos.controles}>
        <div className={estilos.lados} role="group" aria-label="Lado de la jugada">
          {(["menos", "mas"] as const).map((lado) => (
            <button key={lado} type="button" aria-pressed={sentido === lado} onClick={() => setSentido(lado)}>
              {deEquipo ? (lado === "mas" ? rivales.local : rivales.visita) : lado === "mas" ? "Más" : "Menos"}
            </button>
          ))}
        </div>
        {!lineaFija && (
          <div className={estilos.pasos} role="group" aria-label="Mover la línea medio punto">
            <button type="button" onClick={() => acotar(umbral - 0.5)} aria-label="Bajar la línea medio punto">−½</button>
            <button type="button" onClick={() => acotar(umbral + 0.5)} aria-label="Subir la línea medio punto">+½</button>
          </div>
        )}
        <label className={estilos.precio}>
          <span>¿Cuánto paga tu casa?</span>
          <input type="text" inputMode="decimal" autoComplete="off" placeholder="1.90 o −110" value={textoCuota} onChange={(evento) => setTextoCuota(evento.target.value)} />
        </label>
      </div>

      <Resultado soloModelo={jugada.soloModelo} reparto={reparto} justa={cuotaJusta(reparto)} minima={minima} textoCuota={textoCuota} cuota={leerCuota(textoCuota)} />

      <footer className={estilos.pie}>
        <BotonParlay pata={{ pata, sujeto: jugada.sujeto, apuesta, enfrentamiento: jugada.enfrentamiento, inicio: jugada.inicio, prob: reparto.gana, cuota: leerCuota(textoCuota) ?? undefined, equipo: jugada.equipo }} />
        <Compartir tarjeta={{ tipo: "jugada", tono: jugada.equipo?.tono, sujeto: jugada.sujeto, apuesta, detalle: `${jugada.enfrentamiento}, ${hora(jugada.inicio)}`, prob: reparto.gana, minima }} />
        <p>{jugada.soloModelo ? "Nadie publica precio para esto: esto sale solo del modelo, y el modelo solo pierde contra el mercado." : "Arrastra la línea para probar otra. Sale del mercado, con un ajuste pequeño del modelo."}</p>
      </footer>
    </section>
  );
}
