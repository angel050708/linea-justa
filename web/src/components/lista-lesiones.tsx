import Link from "next/link";
import type { Equipo, Lesion } from "@/lib/contrato";
import { LLENADO_ESTADO, NOMBRE_ESTADO } from "@/lib/etiquetas";
import { decimal, fechaHora } from "@/lib/formato";
import { Balon } from "./cien-puntos";
import estilos from "./lista-lesiones.module.css";
import { Siglas } from "./siglas";

export function ListaLesiones({ lesiones, equipos }: { lesiones: Lesion[]; equipos: Equipo[] }) {
  if (!lesiones.length) return <p className="suave">El reporte no trae bajas ni dudas para este partido.</p>;
  return (
    <div className={estilos.equipos}>
      {equipos.map((equipo) => (
        <div key={equipo.id}>
          <h3><Siglas equipo={equipo} /></h3>
          <ul>
            {lesiones.filter((lesion) => lesion.jugador.equipoId === equipo.id).map(({ jugador, estado, motivo, minutosPromedio, actualizado }) => (
              <li key={jugador.id}>
                <span className={estilos.estado}><Balon llenado={LLENADO_ESTADO[estado]} />{NOMBRE_ESTADO[estado]}</span>
                <span>
                  <Link href={`/jugadores/${jugador.id}`} translate="no">{jugador.nombre}</Link>
                  <small>{motivo ?? "Sin motivo publicado"}{minutosPromedio !== null && `. Juega ${decimal(minutosPromedio, 0)} minutos por partido`}. Reporte: {fechaHora(actualizado)}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
