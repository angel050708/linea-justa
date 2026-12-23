"use client";

import { useState } from "react";
import type { Casa, LineaCuota, Mercado } from "@/lib/contrato";
import { cuotaJustaDe, lineaCorta, nombreCasa } from "@/lib/cuotas";
import { ESTADISTICAS, NOMBRE_MERCADO } from "@/lib/etiquetas";
import { cuota as textoCuota } from "@/lib/formato";
import estilos from "./escalera-precios.module.css";

interface Props {
  lineas: LineaCuota[];
  casas: Casa[];
  /** Siglas de cada partido, para escribir los hándicaps. */
  rivales: Record<number, { local: string; visita: string }>;
}

const EL_PARTIDO = "El partido";
const ORDEN: Mercado[] = ["ganador", "handicap", "total", ...ESTADISTICAS];
const sujetoDe = (una: LineaCuota) => una.jugador?.nombre ?? EL_PARTIDO;

/** Líneas contra casas. Primero se elige de quién y qué; así la tabla cabe en el teléfono. */
export function EscaleraPrecios({ lineas, casas, rivales }: Props) {
  const sujetos = [...new Set(lineas.map(sujetoDe))].sort((a, b) => (a === EL_PARTIDO ? -1 : b === EL_PARTIDO ? 1 : a.localeCompare(b, "es")));
  const [sujeto, setSujeto] = useState(sujetos[0] ?? EL_PARTIDO);
  const [mercado, setMercado] = useState<Mercado | null>(null);

  const suyas = lineas.filter((una) => sujetoDe(una) === sujeto);
  const mercados = ORDEN.filter((clave) => suyas.some((una) => una.mercado === clave));
  const elegido = mercado && mercados.includes(mercado) ? mercado : mercados[0];
  const filas = suyas.filter((una) => una.mercado === elegido).sort((a, b) => (a.linea ?? 0) - (b.linea ?? 0) || a.lado.localeCompare(b.lado));
  const columnas = casas.filter((casa) => filas.some((una) => una.precios.some((precio) => precio.casa === casa.id)));

  return (
    <div className={estilos.escalera}>
      {sujetos.length > 1 && <label className="etiqueta">De quién<select className="campo" value={sujeto} onChange={(evento) => setSujeto(evento.target.value)}>{sujetos.map((nombre) => <option key={nombre}>{nombre}</option>)}</select></label>}
      <div className="opciones" role="group" aria-label="Mercado">
        {mercados.map((clave) => <button key={clave} type="button" aria-pressed={clave === elegido} onClick={() => setMercado(clave)}>{NOMBRE_MERCADO[clave]}</button>)}
      </div>
      <div className="tabla-envoltura" tabIndex={0} role="region" aria-label={`Precios de ${sujeto}`}>
        <table className={`tabla ${estilos.tabla}`}>
          <thead><tr><th scope="col">Línea</th><th scope="col">Lo justo</th>{columnas.map((casa) => <th key={casa.id} scope="col">{nombreCasa(casa.id, casas)}</th>)}</tr></thead>
          <tbody>
            {filas.map((una) => {
              const mejor = una.precios[0];
              const justa = mejor && cuotaJustaDe({ cuota: mejor.cuota, ev: una.ev, probFinal: una.probFinal });
              return (
                <tr key={`${una.partidoId}:${una.lado}:${una.linea}`}>
                  <th scope="row">{lineaCorta(una, rivales[una.partidoId] ?? { local: "Local", visita: "Visita" })}</th>
                  <td className="num">{justa ? textoCuota(justa) : "—"}</td>
                  {columnas.map((casa) => {
                    const precio = una.precios.find((candidato) => candidato.casa === casa.id);
                    const vale = precio && una.probMercado !== null && precio.cuota >= una.cuotaMinima;
                    return <td key={casa.id} className="num" data-mejor={(precio && precio === mejor) || undefined}>{precio ? <span className={vale ? "bien" : undefined}>{textoCuota(precio.cuota)}{vale && <span className="solo-lector"> vale la pena</span>}</span> : "—"}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="nota">Subrayado, el mejor precio. En verde, el que paga más de lo justo y vale la pena.</p>
    </div>
  );
}
