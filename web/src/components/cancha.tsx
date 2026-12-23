"use client";

import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Sentido } from "@/lib/probabilidad";
import type { Columnas } from "@/lib/columnas";
import estilos from "./cancha.module.css";

interface Props {
  tablero: Columnas;
  umbral: number;
  sentido: Sentido;
  /** Límites de la línea, en unidades del eje. */
  minimo: number;
  maximo: number;
  /** Lo que se lee en la etiqueta que se arrastra. */
  etiqueta: string;
  /** Lo que anuncia el lector de pantalla. */
  descripcion: string;
  eje: string;
  formatoEje: (valor: number) => string;
  /** Sin esta función la línea queda fija: "gana el partido" no tiene línea que mover. */
  alMover?: (umbral: number) => void;
}

const estadoDe = (valor: number, umbral: number, sentido: Sentido) =>
  valor === umbral ? "nula" : valor > umbral === (sentido === "mas") ? "gana" : "pierde";

/** Todo lo que puede pasar, una columna por resultado, y la línea que decide. */
export function Cancha({ tablero, umbral, sentido, minimo, maximo, etiqueta, descripcion, eje, formatoEje, alMover }: Props) {
  const pista = useRef<HTMLDivElement>(null);
  const arrastre = useRef<number | null>(null);
  const { desde, hasta } = tablero;
  const aPorcentaje = (valor: number) => ((valor - desde) / (hasta - desde)) * 100;
  const posicion = aPorcentaje(umbral);
  const marcas = useMemo(() => marcasDelEje(desde, hasta), [desde, hasta]);

  const mover = (valor: number) => alMover?.(Math.min(maximo, Math.max(minimo, Math.round(valor * 2) / 2)));

  function seguir(evento: PointerEvent) {
    const caja = pista.current?.getBoundingClientRect();
    if (caja && arrastre.current === evento.pointerId) mover(desde + ((evento.clientX - caja.left) / caja.width) * (hasta - desde));
  }
  function empezar(evento: PointerEvent<HTMLDivElement>) {
    if (!alMover || arrastre.current !== null || evento.button !== 0) return;
    arrastre.current = evento.pointerId;
    evento.currentTarget.setPointerCapture(evento.pointerId);
    seguir(evento);
  }
  const soltar = () => (arrastre.current = null);

  function teclear(evento: KeyboardEvent) {
    const pasos: Record<string, number> = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5, PageUp: 5, PageDown: -5, Home: -Infinity, End: Infinity };
    const paso = pasos[evento.key];
    if (paso === undefined) return;
    evento.preventDefault();
    mover(umbral + paso);
  }

  return (
    <div className={estilos.cancha}>
      <div ref={pista} className={estilos.pista} data-movible={alMover ? true : undefined} onPointerDown={empezar} onPointerMove={seguir} onPointerUp={soltar} onPointerCancel={soltar}>
        <div className={estilos.columnas} data-juntas={tablero.barras.length > 40 || undefined} aria-hidden="true">
          {tablero.barras.map(({ valor, alto }) => <i key={valor} data-estado={estadoDe(valor, umbral, sentido)} style={{ height: `${alto}%` }} />)}
        </div>
        <div className={estilos.linea} style={{ left: `${posicion}%` }}>
          <div
            className={estilos.agarre}
            data-borde={posicion < 14 ? "inicio" : posicion > 86 ? "fin" : undefined}
            {...(alMover && {
              role: "slider", tabIndex: 0, "aria-label": "Línea de la jugada", "aria-valuemin": minimo, "aria-valuemax": maximo,
              "aria-valuenow": umbral, "aria-valuetext": descripcion, onKeyDown: teclear,
            })}
          >
            <span translate="no">{etiqueta}</span>
          </div>
        </div>
      </div>
      <div className={estilos.eje} aria-hidden="true">
        {marcas.map((marca) => <span key={marca} style={{ left: `${aPorcentaje(marca)}%` }}>{formatoEje(marca)}</span>)}
      </div>
      <p className={estilos.nombreEje}>{eje}</p>
    </div>
  );
}

function marcasDelEje(desde: number, hasta: number): number[] {
  const rango = hasta - desde;
  const paso = [1, 2, 5, 10, 20, 50].find((candidato) => rango / candidato <= 8) ?? 100;
  const primera = Math.ceil((desde + rango * 0.02) / paso) * paso;
  return Array.from({ length: Math.floor((hasta - rango * 0.02 - primera) / paso) + 1 }, (_, i) => primera + i * paso);
}
