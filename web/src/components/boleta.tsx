import type { ReactNode } from "react";
import type { Resultado } from "@/lib/contrato";
import { NOMBRE_RESULTADO } from "@/lib/etiquetas";
import { juzgarParlay } from "@/lib/cuotas";
import { cuota, cuotaMinimaTexto, unaDeCada } from "@/lib/formato";
import estilos from "./boleta.module.css";
import { EscaleraParlay, type Peldano } from "./escalera-parlay";
import { ProbabilidadConjunta } from "./probabilidad-conjunta";

interface Props {
  titulo: string;
  detalle: string;
  peldanos: Peldano[];
  conjunta: number;
  independiente: number;
  justa: number;
  minima: number;
  paga: number | null;
  ev: number | null;
  resultado?: Resultado;
  /** Ya se está jugando: el precio deja de importar. */
  enJuego?: ReactNode;
  children?: ReactNode;
}

/** Un parlay completo: cuánto paga, cómo se va achicando y si ese precio conviene. */
export function Boleta({ titulo, detalle, peldanos, conjunta, independiente, justa, minima, paga, ev, resultado = "pendiente", enJuego, children }: Props) {
  const veredicto = paga === null ? null : juzgarParlay({ paga, justa, minima, ev });
  return (
    <article className={estilos.boleta}>
      <header>
        <div><h3>{titulo}</h3><p className="suave">{detalle}</p></div>
        <p className={estilos.paga}><span>{paga === null ? "Pide" : "Paga"}</span><b>{paga === null ? cuotaMinimaTexto(minima) : cuota(paga)}</b></p>
      </header>
      <EscaleraParlay peldanos={peldanos} conjunta={conjunta} />
      <div className={estilos.total}>
        {enJuego && resultado === "pendiente"
          ? <p className={estilos.va}>{enJuego}<span className="suave">Antes de empezar salía {unaDeCada(conjunta)}.</span></p>
          : <ProbabilidadConjunta conjunta={conjunta} independiente={independiente} minima={minima} paga={paga} />}
        {resultado !== "pendiente"
          ? <p><b className={resultado === "gana" ? "bien" : resultado === "pierde" ? "mal" : undefined}>{NOMBRE_RESULTADO[resultado]}.</b></p>
          : !enJuego && (veredicto
            ? <p><b className={veredicto.vale ? "bien" : undefined}>{veredicto.titulo}</b> {veredicto.detalle}</p>
            : <p>Tómalo solo si te pagan {cuotaMinimaTexto(minima)} o más. Lo justo es {cuota(justa)}.</p>)}
        {children}
      </div>
    </article>
  );
}
