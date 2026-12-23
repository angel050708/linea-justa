"use client";

import { useId, useState } from "react";
import type { Casa } from "@/lib/contrato";
import { cuotaJustaDe, describirMovimiento, juzgarCuota, nombreCasa } from "@/lib/cuotas";
import { conSigno, cuota as textoCuota, hora } from "@/lib/formato";
import type { JugadaCuota } from "@/lib/jugadas";
import { BotonPrecio } from "./boton-precio";
import { Explorador } from "./explorador";
import { Ficha } from "./ficha";
import estilos from "./fila-pick.module.css";
import { Medida } from "./medida";
import { PreciosPorCasa } from "./precios-por-casa";
import { Veredicto } from "./veredicto";

export function FilaCuota({ jugadaCuota, casas }: { jugadaCuota: JugadaCuota; casas: Casa[] }) {
  const [abierta, setAbierta] = useState(false);
  const idPanel = useId();
  const { cuota: linea, apuesta, enfrentamiento, jugada, evMinimo, empezado, equipo } = jugadaCuota;
  const mejor = linea.precios[0];
  if (!mejor) return null;
  const justa = cuotaJustaDe({ cuota: mejor.cuota, ev: linea.ev, probFinal: linea.probFinal });
  const movimiento = Math.abs(linea.movimiento ?? 0) >= 0.01 ? describirMovimiento(linea.movimiento) : null;
  return (
    <li className={estilos.fila} data-abierta={abierta || undefined}>
      <button className={estilos.resumen} type="button" aria-expanded={abierta} aria-controls={idPanel} onClick={() => setAbierta(!abierta)}>
        <Ficha equipo={equipo} />
        <span className={estilos.jugada}>
          <span className={estilos.sujeto} translate="no">{linea.jugador?.nombre ?? enfrentamiento}</span>
          <span className={estilos.apuesta}>{apuesta}</span>
          <span className={estilos.contexto}>{linea.jugador && `${enfrentamiento}, `}{hora(linea.inicio)}</span>
          {empezado && <b className={estilos.empezado}>Ya empezó</b>}
          {movimiento && <span className={estilos.contexto}>{movimiento}</span>}
        </span>
        <span className={estilos.probabilidad}>
          <Medida lleno={linea.probFinal * 100} linea={100 / mejor.cuota} tono={equipo?.tono} />
          <span><span>Sale {Math.round(linea.probFinal * 100)} de 100</span><span className="suave">{nombreCasa(mejor.casa, casas)}{justa !== null && `, justo ${textoCuota(justa)}`}</span></span>
        </span>
        <span className={estilos.ventaja}>
          <Veredicto tipo={juzgarCuota({ ...linea, cuota: mejor.cuota })} />
          <span>{conSigno(linea.ev * 100)} por cada 100</span>
        </span>
      </button>
      <BotonPrecio
        cerrada={empezado} precio={textoCuota(mejor.cuota)}
        pata={{
          pata: { partidoId: linea.partidoId, jugadorId: linea.jugador?.id ?? null, mercado: linea.mercado, lado: linea.lado, linea: linea.linea },
          sujeto: linea.jugador?.nombre ?? enfrentamiento, apuesta, enfrentamiento, inicio: linea.inicio, prob: linea.probFinal, cuota: mejor.cuota, equipo,
        }}
      />
      <div id={idPanel} hidden={!abierta} className={estilos.panel}>
        {abierta && (
          <>
            <PreciosPorCasa linea={linea} casas={casas} justa={justa} />
            {jugada && <Explorador jugada={jugada} evMinimo={evMinimo} cuotaInicial={mejor.cuota} />}
          </>
        )}
      </div>
    </li>
  );
}
