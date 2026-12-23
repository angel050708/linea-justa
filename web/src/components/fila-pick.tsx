"use client";

import { useId, useState } from "react";
import { nombreCasa } from "@/lib/cuotas";
import { NOMBRE_RESULTADO } from "@/lib/etiquetas";
import { conSigno, cuota, cuotaMinimaTexto, decimal, entero, hora, porcentaje } from "@/lib/formato";
import type { JugadaPick } from "@/lib/jugadas";
import { BotonPrecio } from "./boton-precio";
import { Explorador } from "./explorador";
import { Ficha } from "./ficha";
import estilos from "./fila-pick.module.css";
import { Medida } from "./medida";

export function FilaPick({ jugadaPick, angosta = false }: { jugadaPick: JugadaPick; angosta?: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const idPanel = useId();
  const { pick, apuesta, enfrentamiento, empezado, equipo } = jugadaPick;
  const conPrecio = pick.tipo !== "referencia" && pick.cuota !== null;
  const precio = conPrecio ? pick.cuota! : pick.cuotaMinima;
  const sale = Math.round(pick.probFinal * 100);
  const sujeto = pick.jugador?.nombre ?? enfrentamiento;
  const { partidoId, mercado, lado, linea } = pick;
  return (
    <li className={estilos.fila} data-abierta={abierta || undefined} data-angosta={angosta || undefined}>
      <button className={estilos.resumen} type="button" aria-expanded={abierta} aria-controls={idPanel} onClick={() => setAbierta(!abierta)}>
        <Ficha equipo={equipo} />
        <span className={estilos.jugada}>
          <span className={estilos.sujeto} translate="no">{sujeto}</span>
          <span className={estilos.apuesta}>{apuesta}</span>
          <span className={estilos.contexto}>{pick.jugador && `${enfrentamiento}, `}{empezado && pick.resultado === "pendiente" ? "ya empezó" : hora(pick.inicio)}</span>
        </span>
        <span className={estilos.probabilidad}>
          <Medida lleno={pick.probFinal * 100} linea={100 / precio} tono={equipo?.tono} />
          <span><span>Sale {sale} de 100</span><Lectura pick={pick} conPrecio={conPrecio} /></span>
        </span>
      </button>
      <BotonPrecio
        cerrada={empezado} precio={conPrecio ? cuota(precio) : cuotaMinimaTexto(precio)}
        pata={{ pata: { partidoId, jugadorId: pick.jugador?.id ?? null, mercado, lado, linea }, sujeto, apuesta, enfrentamiento, inicio: pick.inicio, prob: pick.probFinal, cuota: conPrecio ? precio : undefined, equipo }}
      />
      <div id={idPanel} hidden={!abierta} className={estilos.panel}>{abierta && <Detalle jugadaPick={jugadaPick} />}</div>
    </li>
  );
}

function Lectura({ pick, conPrecio }: Pick<JugadaPick, "pick"> & { conPrecio: boolean }) {
  if (pick.resultado !== "pendiente") {
    const quedo = pick.valorReal !== null && `, quedó en ${pick.mercado === "handicap" ? conSigno(pick.valorReal, 0) : entero(pick.valorReal)}`;
    return <b className={pick.resultado === "gana" ? "bien" : pick.resultado === "pierde" ? "mal" : undefined}>{NOMBRE_RESULTADO[pick.resultado]}{quedo}</b>;
  }
  if (!conPrecio) return <span className="suave">tómala desde ese precio</span>;
  const casa = pick.casa ? nombreCasa(pick.casa) : "Una casa";
  return pick.tipo === "valor" ? <b className="bien">{casa}, justo {cuota(pick.cuotaJusta)}</b> : <span className="suave">{casa}, justo {cuota(pick.cuotaJusta)}</span>;
}

function Detalle({ jugadaPick: { pick, jugada, evMinimo } }: { jugadaPick: JugadaPick }) {
  return (
    <>
      <div className={estilos.razones}>
        <div>
          <h3>Por qué</h3>
          <ul>{pick.razones.map((razon) => <li key={razon}>{razon}</li>)}</ul>
        </div>
        <dl>
          <div><dt>Mercado</dt><dd className="num">{pick.probMercado === null ? "sin precio" : porcentaje(pick.probMercado)}</dd></div>
          <div><dt>Modelo solo</dt><dd className="num">{porcentaje(pick.probModelo)}</dd></div>
          <div><dt>Acepta desde</dt><dd className="num">{cuotaMinimaTexto(pick.cuotaMinima)}</dd></div>
          <div><dt>Valor esperado</dt><dd className="num">{pick.ev === null ? "según el precio" : `${conSigno(pick.ev * 100)} por cada 100`}</dd></div>
          {pick.fraccionBanca !== null && pick.tipo !== "arriesgado" && <div><dt>Apuesta sugerida</dt><dd className="num">{decimal(pick.fraccionBanca * 100)}{"\u00a0"}% de la banca</dd></div>}
          {pick.clv !== null && <div><dt>Contra el cierre</dt><dd className="num">{conSigno(pick.clv * 100)}{"\u00a0"}%</dd></div>}
        </dl>
      </div>
      {jugada
        ? <Explorador jugada={jugada} evMinimo={evMinimo} cuotaInicial={pick.cuota} />
        : <p className="nota">Este partido ya no trae la distribución completa, así que solo se muestran los números publicados.</p>}
    </>
  );
}
