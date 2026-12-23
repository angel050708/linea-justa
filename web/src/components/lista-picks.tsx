"use client";

import { useState } from "react";
import type { Mercado, PicksDia, TramoRiesgo } from "@/lib/contrato";
import { NOMBRE_MERCADO } from "@/lib/etiquetas";
import { plural } from "@/lib/formato";
import type { JugadaPick } from "@/lib/jugadas";
import { FilaPick } from "./fila-pick";
import { HistoriaRiesgo } from "./historia-riesgo";
import estilos from "./lista-picks.module.css";
import { MasEnPro } from "./pro";

const TODO = "";
const GRUPOS = [
  { tipo: "valor", titulo: "Valor", idea: "Una casa paga más que el precio justo. Confirma que siga pagando eso antes de apostar." },
  { tipo: "referencia", titulo: "Referencia", idea: "Nadie las paga bien todavía. Tómalas solo si tu casa paga el mínimo o más." },
  { tipo: "arriesgado", titulo: "Arriesgadas", idea: null },
] as const;

interface Filtros {
  mercado: string;
  partido: string;
  tipo: string;
  confianza: string;
}
const SIN_FILTROS: Filtros = { mercado: TODO, partido: TODO, tipo: TODO, confianza: TODO };

const pasa = ({ pick }: JugadaPick, { mercado, partido, tipo, confianza }: Filtros) =>
  (!mercado || pick.mercado === mercado) && (!partido || String(pick.partidoId) === partido) && (!tipo || pick.tipo === tipo) && (!confianza || pick.confianza >= Number(confianza));

export function ListaPicks({ picks, tramos, bloqueados }: { picks: JugadaPick[]; tramos: TramoRiesgo[]; bloqueados: PicksDia["bloqueados"] }) {
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const visibles = picks.filter((pick) => pasa(pick, filtros));
  const mercados = [...new Set(picks.map(({ pick }) => pick.mercado))];
  const partidos = [...new Map(picks.map(({ pick, enfrentamiento }) => [String(pick.partidoId), enfrentamiento]))];
  const cambiar = (cambio: Partial<Filtros>) => setFiltros({ ...filtros, ...cambio });
  return (
    <>
      <div className={estilos.barra} role="group" aria-label="Filtros">
        <Filtro nombre="Mercado" valor={filtros.mercado} opciones={mercados.map((mercado: Mercado) => [mercado, NOMBRE_MERCADO[mercado]])} alCambiar={(mercado) => cambiar({ mercado })} />
        <Filtro nombre="Partido" valor={filtros.partido} opciones={partidos} alCambiar={(partido) => cambiar({ partido })} />
        <Filtro nombre="Tipo" valor={filtros.tipo} opciones={GRUPOS.map(({ tipo, titulo }) => [tipo, titulo])} alCambiar={(tipo) => cambiar({ tipo })} />
        <Filtro nombre="Confianza" valor={filtros.confianza} opciones={[["2", "Media o alta"], ["3", "Solo alta"]]} alCambiar={(confianza) => cambiar({ confianza })} />
        <p role="status">{plural(visibles.length, "pick", "picks")}</p>
      </div>
      {!visibles.length && (
        <p>Ningún pick cumple esos filtros. <button type="button" className={estilos.limpiar} onClick={() => setFiltros(SIN_FILTROS)}>Quitar filtros</button></p>
      )}
      {GRUPOS.map(({ tipo, titulo, idea }) => {
        const grupo = visibles.filter(({ pick }) => pick.tipo === tipo);
        return grupo.length > 0 && (
          <section key={tipo} className="seccion">
            <div className="encabezado"><h2>{titulo}</h2>{idea ? <p className="suave">{idea}</p> : <HistoriaRiesgo tramos={tramos} />}</div>
            <ul>{grupo.map((pick) => <FilaPick key={pick.pick.id} jugadaPick={pick} />)}</ul>
            {filtros === SIN_FILTROS && <MasEnPro cantidad={bloqueados[tipo]} que={tipo === "valor" ? "con valor" : tipo === "referencia" ? "de referencia" : "arriesgadas"} />}
          </section>
        );
      })}
    </>
  );
}

function Filtro({ nombre, valor, opciones, alCambiar }: { nombre: string; valor: string; opciones: (readonly [string, string])[]; alCambiar: (valor: string) => void }) {
  return (
    <label className="etiqueta">
      {nombre}
      <select className="campo" value={valor} onChange={(evento) => alCambiar(evento.target.value)}>
        <option value={TODO}>Todos</option>
        {opciones.map(([clave, texto]) => <option key={clave} value={clave}>{texto}</option>)}
      </select>
    </label>
  );
}
