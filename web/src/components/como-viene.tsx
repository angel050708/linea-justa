import type { PromediosJugador } from "@/lib/contrato";
import { conSigno, decimal } from "@/lib/formato";
import estilos from "./como-viene.module.css";
import { Medida } from "./medida";

const FILAS = [["pts", "Puntos"], ["reb", "Rebotes"], ["ast", "Asistencias"], ["fg3", "Triples"], ["min", "Minutos"]] as const;
const HOLGURA = 1.35;

/** Sus últimos 10 contra su propia temporada. */
export function ComoViene({ temporada, ultimos, tono }: { temporada: PromediosJugador; ultimos: PromediosJugador; tono: string }) {
  return (
    <ul className={estilos.filas}>
      {FILAS.map(([clave, nombre]) => {
        const [ahora, normal] = [ultimos[clave], temporada[clave]];
        const tope = Math.max(ahora, normal * HOLGURA, 0.1);
        return (
          <li key={clave}>
            <p><b>{nombre}</b><span><b>{decimal(ahora)}</b> <span className="suave">({conSigno(ahora - normal)})</span></span></p>
            <Medida lleno={(ahora / tope) * 100} linea={(normal / tope) * 100} tono={tono} />
          </li>
        );
      })}
    </ul>
  );
}
