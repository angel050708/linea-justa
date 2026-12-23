import { coloresEquipo } from "@/lib/color";
import type { Equipo } from "@/lib/contrato";
import estilos from "./siglas.module.css";

export function Siglas({ equipo, grande = false }: { equipo: Equipo; grande?: boolean }) {
  const { fondo, tinta } = coloresEquipo(equipo.color);
  return (
    <abbr className={estilos.siglas} data-grande={grande || undefined} title={`${equipo.ciudad} ${equipo.nombre}`} translate="no" style={{ background: fondo, color: tinta }}>
      {equipo.abrev}
    </abbr>
  );
}
