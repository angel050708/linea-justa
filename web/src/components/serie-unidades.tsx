"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Rendimiento } from "@/lib/contrato";
import { conSigno, diaMes } from "@/lib/formato";
import estilos from "./serie-unidades.module.css";

type Dia = Rendimiento["registro"]["serie"][number];

/** Unidades acumuladas día a día, con el cero siempre a la vista. */
export function SerieUnidades({ serie }: { serie: Dia[] }) {
  const dias = serie.filter((dia): dia is Dia & { unidades: number } => dia.unidades !== null);
  const [marcado, setMarcado] = useState<number | null>(null);
  const indice = Math.min(marcado ?? dias.length - 1, dias.length - 1);
  const actual = dias[indice]!;
  const valores = dias.map((dia) => dia.unidades);
  const alto = Math.max(1, ...valores) * 1.1;
  const bajo = Math.min(-1, ...valores) * 1.1;
  const x = (i: number) => (dias.length === 1 ? 50 : (i / (dias.length - 1)) * 100);
  const y = (valor: number) => ((alto - valor) / (alto - bajo)) * 100;

  const senalar = (evento: PointerEvent<HTMLDivElement>) => {
    const caja = evento.currentTarget.getBoundingClientRect();
    setMarcado(Math.max(0, Math.min(dias.length - 1, Math.round(((evento.clientX - caja.left) / caja.width) * (dias.length - 1)))));
  };
  const teclear = (evento: KeyboardEvent) => {
    const paso = evento.key === "ArrowLeft" ? -1 : evento.key === "ArrowRight" ? 1 : 0;
    if (!paso) return;
    evento.preventDefault();
    setMarcado(Math.max(0, Math.min(dias.length - 1, indice + paso)));
  };

  return (
    <figure className={estilos.serie}>
      <figcaption>
        <b>Unidades acumuladas</b>
        <span>{diaMes(actual.fecha)}: <b className="num">{conSigno(actual.unidades)}</b>, {actual.aciertos} de {actual.total} ese día</span>
      </figcaption>
      <div
        className={estilos.plano} role="slider" tabIndex={0} aria-label="Unidades acumuladas por día" aria-valuemin={1} aria-valuemax={dias.length} aria-valuenow={indice + 1}
        aria-valuetext={`${diaMes(actual.fecha)}: ${conSigno(actual.unidades)} unidades`} onPointerMove={senalar} onPointerDown={senalar} onPointerLeave={() => setMarcado(null)} onKeyDown={teclear}
      >
        <span className={estilos.cero} style={{ top: `${y(0)}%` }}><small>0</small></span>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={dias.map((dia, i) => `${x(i)},${y(dia.unidades)}`).join(" ")} />
        </svg>
        <span className={estilos.punto} style={{ left: `${x(indice)}%`, top: `${y(actual.unidades)}%` }} />
      </div>
      <p className={estilos.fechas}><span>{diaMes(dias[0]!.fecha)}</span><span>{diaMes(dias.at(-1)!.fecha)}</span></p>
    </figure>
  );
}
