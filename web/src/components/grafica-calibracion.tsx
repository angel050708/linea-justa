"use client";

import { useState } from "react";
import type { PuntoCalibracion } from "@/lib/contrato";
import { CORTO_ESTADISTICA } from "@/lib/etiquetas";
import { entero, porcentaje } from "@/lib/formato";
import estilos from "./grafica-calibracion.module.css";

type Clave = PuntoCalibracion["estadistica"];
const nombreDe = (clave: Clave) => (clave === "todas" ? "Todas" : CORTO_ESTADISTICA[clave]);
const MARCAS = [0, 0.25, 0.5, 0.75, 1];

export function GraficaCalibracion({ puntos }: { puntos: PuntoCalibracion[] }) {
  const claves = [...new Set(puntos.map((punto) => punto.estadistica))];
  const [elegida, setElegida] = useState<Clave>(claves.includes("todas") ? "todas" : (claves[0] ?? "todas"));
  const visibles = puntos.filter((punto) => punto.estadistica === elegida).sort((a, b) => a.predicha - b.predicha);
  if (!visibles.length) return <p className="suave">Todavía no hay datos de calibración.</p>;
  const mayor = Math.max(...visibles.map((punto) => punto.muestras));
  const peor = visibles.reduce((a, b) => (Math.abs(a.observada - a.predicha) >= Math.abs(b.observada - b.predicha) ? a : b));
  return (
    <>
      <div className="opciones" role="group" aria-label="Estadística">
        {claves.map((clave) => <button key={clave} type="button" aria-pressed={clave === elegida} onClick={() => setElegida(clave)}>{nombreDe(clave)}</button>)}
      </div>
      <div className={estilos.calibracion}>
        <figure>
          <div className={estilos.plano} aria-hidden="true">
            <svg viewBox="0 0 100 100"><path d="M0 100L100 0" /></svg>
            {MARCAS.map((marca) => (
              <span key={marca}>
                <small className={estilos.vertical} style={{ bottom: `${marca * 100}%` }}>{marca * 100}</small>
                <small className={estilos.horizontal} style={{ left: `${marca * 100}%` }}>{marca * 100}</small>
              </span>
            ))}
            {visibles.map((punto) => (
              <i key={punto.predicha} title={`Dijo ${porcentaje(punto.predicha)}, pasó ${porcentaje(punto.observada, 1)}`} style={{ left: `${punto.predicha * 100}%`, bottom: `${punto.observada * 100}%`, width: `${0.625 + Math.sqrt(punto.muestras / mayor) * 0.75}rem` }} />
            ))}
          </div>
          <figcaption>Hacia la derecha, lo que dijo (%). Hacia arriba, lo que pasó (%). Sobre la diagonal es perfecto; el punto más grande tiene más casos.</figcaption>
        </figure>
        <div>
          <p>Donde más se desvía: dijo <b className="num">{porcentaje(peor.predicha)}</b> y pasó <b className="num">{porcentaje(peor.observada, 1)}</b>.</p>
          <table className="tabla">
            <thead><tr><th scope="col">Dijo</th><th scope="col">Pasó</th><th scope="col">Casos</th></tr></thead>
            <tbody>{visibles.map((punto) => <tr key={punto.predicha}><th scope="row" className="num">{porcentaje(punto.predicha)}</th><td className="num">{porcentaje(punto.observada, 1)}</td><td className="num">{entero(punto.muestras)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </>
  );
}
