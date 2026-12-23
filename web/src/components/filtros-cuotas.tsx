"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Casa } from "@/lib/contrato";
import { RANGOS, VENTAJAS, direccionCuotas, type FiltrosCuotas as Filtros } from "@/lib/cuotas";
import { MERCADOS, NOMBRE_MERCADO } from "@/lib/etiquetas";
import estilos from "./filtros-cuotas.module.css";

interface Props {
  filtros: Filtros;
  partidos: { id: number; nombre: string }[];
  casas: Casa[];
}

/** Los filtros viven en la dirección: se pueden guardar, compartir y deshacer con "atrás". */
export function FiltrosCuotas({ filtros, partidos, casas }: Props) {
  const navegador = useRouter();
  const [cargando, iniciar] = useTransition();
  const [abiertos, setAbiertos] = useState(false);
  const puestos = [filtros.mercado, filtros.partido, filtros.casa].filter(Boolean).length + Number(filtros.ventaja !== "3");
  const cambiar = (cambio: Parameters<typeof direccionCuotas>[1]) => iniciar(() => navegador.push(direccionCuotas(filtros, cambio), { scroll: false }));
  return (
    <div className={estilos.filtros} data-cargando={cargando || undefined} aria-busy={cargando}>
      <nav className="opciones" aria-label="Cuánto paga">
        {[{ clave: undefined, nombre: "Cualquier pago" }, ...RANGOS].map(({ clave, nombre }) => (
          <Link key={nombre} href={direccionCuotas(filtros, { cuota: clave })} scroll={false} aria-current={filtros.cuota === clave ? "true" : undefined}>{nombre}</Link>
        ))}
      </nav>
      <button type="button" className={`boton ${estilos.mostrar}`} data-suave aria-expanded={abiertos} aria-controls="mas-filtros" onClick={() => setAbiertos(!abiertos)}>
        {abiertos ? "Ocultar filtros" : puestos ? `Más filtros (${puestos} en uso)` : "Más filtros"}
      </button>
      <div id="mas-filtros" className={estilos.listas} data-abiertos={abiertos || undefined}>
        <Lista nombre="Ventaja por cada 100" valor={filtros.ventaja} opciones={VENTAJAS.map((una) => [una.clave, una.nombre])} alCambiar={(ventaja) => cambiar({ ventaja })} />
        <Lista nombre="Mercado" todos valor={filtros.mercado} opciones={MERCADOS.map((clave) => [clave, NOMBRE_MERCADO[clave]])} alCambiar={(mercado) => cambiar({ mercado })} />
        <Lista nombre="Partido" todos valor={filtros.partido} opciones={partidos.map(({ id, nombre }) => [String(id), nombre])} alCambiar={(partido) => cambiar({ partido })} />
        <Lista nombre="Casa" todos valor={filtros.casa} opciones={casas.map(({ id, nombre }) => [id, nombre])} alCambiar={(casa) => cambiar({ casa })} />
      </div>
    </div>
  );
}

interface PropsLista {
  nombre: string;
  valor: string | undefined;
  opciones: (readonly [string, string])[];
  todos?: boolean;
  alCambiar: (valor: string) => void;
}

function Lista({ nombre, valor = "", opciones, todos = false, alCambiar }: PropsLista) {
  return (
    <label className="etiqueta">
      {nombre}
      <select className="campo" value={valor} onChange={(evento) => alCambiar(evento.target.value)}>
        {todos && <option value="">{nombre === "Casa" ? "Todas" : "Todos"}</option>}
        {opciones.map(([clave, texto]) => <option key={clave} value={clave}>{texto}</option>)}
      </select>
    </label>
  );
}
