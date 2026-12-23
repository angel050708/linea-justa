import type { Ficha as Datos } from "@/lib/jugadas";
import estilos from "./ficha.module.css";

/** El dorsal sobre el color de su equipo. Sin dorsal, la sigla; si la jugada es de los dos equipos, `sinEquipo`. */
export function Ficha({ equipo, sinEquipo = "Los 2" }: { equipo: Datos | null | undefined; sinEquipo?: string }) {
  return (
    <span className={estilos.ficha} data-dorsal={equipo?.dorsal ? "" : undefined} style={equipo ? { background: equipo.tono } : undefined} translate="no" aria-hidden="true">
      {equipo?.dorsal ?? equipo?.abrev ?? sinEquipo}
    </span>
  );
}
