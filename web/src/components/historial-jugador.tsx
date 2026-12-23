"use client";

import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Estadistica, PartidoJugador } from "@/lib/contrato";
import { CORTO_ESTADISTICA, NOMBRE_ESTADISTICA } from "@/lib/etiquetas";
import { decimal, diaMes, linea as textoLinea } from "@/lib/formato";
import estilos from "./historial-jugador.module.css";
import { SelectorEstadistica } from "./selector-estadistica";

type Base = "pts" | "reb" | "ast" | "fg3" | "stl" | "blk" | "tov";
const PARTES: Record<Estadistica, Base[]> = {
  pts: ["pts"], reb: ["reb"], ast: ["ast"], fg3: ["fg3"], stl: ["stl"], blk: ["blk"], tov: ["tov"],
  pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"],
};
const CUANTOS = [10, 30] as const;
const CON_NUMERO = 10;

interface Props {
  partidos: PartidoJugador[];
  siglas: Record<number, string>;
  lineas: Partial<Record<Estadistica, number>>;
  tono: string;
}

export function HistorialJugador({ partidos, siglas, lineas, tono }: Props) {
  const [estadistica, setEstadistica] = useState<Estadistica>("pts");
  const [elegidas, setElegidas] = useState<Partial<Record<Estadistica, number>>>({});
  const [cuantos, setCuantos] = useState<number>(CUANTOS[0]);
  const [marcado, setMarcado] = useState<number | null>(null);

  const juegos = [...partidos].sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-cuantos);
  const valores = juegos.map((partido) => PARTES[estadistica].reduce((suma, parte) => suma + partido[parte], 0));
  const promedio = valores.reduce((suma, valor) => suma + valor, 0) / valores.length;
  const linea = elegidas[estadistica] ?? lineas[estadistica] ?? Math.floor(promedio) + 0.5;
  const tope = Math.max(...valores, linea) * 1.08 || 1;
  const pasaron = valores.filter((valor) => valor > linea).length;
  const indice = marcado ?? juegos.length - 1;
  const actual = juegos[Math.min(indice, juegos.length - 1)]!;

  const senalar = (evento: PointerEvent<HTMLDivElement>) => {
    const caja = evento.currentTarget.getBoundingClientRect();
    setMarcado(Math.max(0, Math.min(juegos.length - 1, Math.floor(((evento.clientX - caja.left) / caja.width) * juegos.length))));
  };
  const teclear = (evento: KeyboardEvent) => {
    const paso = evento.key === "ArrowLeft" ? -1 : evento.key === "ArrowRight" ? 1 : 0;
    if (!paso) return;
    evento.preventDefault();
    setMarcado(Math.max(0, Math.min(juegos.length - 1, indice + paso)));
  };
  const moverLinea = (paso: number) => setElegidas({ ...elegidas, [estadistica]: Math.max(0.5, linea + paso) });

  return (
    <section className="seccion">
      <h2>Pasó de {textoLinea(linea)} {NOMBRE_ESTADISTICA[estadistica]} en {pasaron} de sus últimos {valores.length}</h2>
      <SelectorEstadistica valor={estadistica} alCambiar={setEstadistica} />
      <div className={estilos.resumen}>
        <div role="group" aria-label="Cuántos partidos" className={estilos.pasos}>
          {CUANTOS.map((uno) => <button key={uno} type="button" aria-pressed={cuantos === uno} onClick={() => { setCuantos(uno); setMarcado(null); }}>Últimos {uno}</button>)}
        </div>
        <div role="group" aria-label="Mover la línea" className={estilos.pasos}>
          <button type="button" onClick={() => moverLinea(-1)} aria-label="Bajar la línea un punto">−1</button>
          <button type="button" onClick={() => moverLinea(1)} aria-label="Subir la línea un punto">+1</button>
        </div>
      </div>
      <div
        className={estilos.grafica} style={{ "--tono": tono } as CSSProperties} role="slider" tabIndex={0} aria-label={`${CORTO_ESTADISTICA[estadistica]} por partido`} aria-valuemin={1} aria-valuemax={juegos.length} aria-valuenow={indice + 1}
        aria-valuetext={`${diaMes(actual.fecha)}: ${valores[indice]} ${NOMBRE_ESTADISTICA[estadistica]}`} onPointerMove={senalar} onPointerDown={senalar} onPointerLeave={() => setMarcado(null)} onKeyDown={teclear}
      >
        <span className={estilos.linea} style={{ bottom: `${(linea / tope) * 100}%` }}><b>{textoLinea(linea)}</b></span>
        {juegos.map((partido, i) => (
          <span key={partido.partidoId} className={estilos.juego} data-encima={valores[i]! > linea || undefined} data-marcado={i === marcado || undefined} style={{ height: `${(valores[i]! / tope) * 100}%` }}>{juegos.length <= CON_NUMERO && <b aria-hidden="true">{valores[i]}</b>}</span>
        ))}
      </div>
      <p className={estilos.lectura}>
        <b>{diaMes(actual.fecha)}, {actual.esLocal ? "contra" : "en"} {siglas[actual.rivalId] ?? "rival"}:</b> {valores[Math.min(indice, valores.length - 1)]} {NOMBRE_ESTADISTICA[estadistica]} en {actual.min} minutos{!actual.titular && ", desde la banca"}.
      </p>
      <p className="nota">Con color, los que pasaron la línea. Promedio de estos partidos: {decimal(promedio)}.</p>
      <TablaPartidos juegos={juegos.toReversed()} siglas={siglas} />
    </section>
  );
}

function TablaPartidos({ juegos, siglas }: { juegos: PartidoJugador[]; siglas: Record<number, string> }) {
  const columnas = ["min", "pts", "reb", "ast", "fg3", "stl", "blk", "tov"] as const;
  return (
    <details className="detalle">
      <summary>Ver la tabla de partidos</summary>
      <div className="tabla-envoltura" tabIndex={0} role="region" aria-label="Tabla de partidos">
        <table className="tabla">
          <thead><tr><th scope="col">Partido</th>{["Min", "Pts", "Reb", "Ast", "3P", "Rob", "Tap", "Pér"].map((nombre) => <th key={nombre} scope="col">{nombre}</th>)}</tr></thead>
          <tbody>
            {juegos.map((juego) => (
              <tr key={juego.partidoId}><th scope="row" style={{ whiteSpace: "nowrap" }}>{diaMes(juego.fecha)} {juego.esLocal ? "vs" : "en"} {siglas[juego.rivalId]}</th>{columnas.map((clave) => <td key={clave} className="num">{juego[clave]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
