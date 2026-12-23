import type { PromediosJugador } from "@/lib/contrato";
import { decimal, porcentaje } from "@/lib/formato";
import estilos from "./tabla-promedios.module.css";

const COLUMNAS: [keyof PromediosJugador, string, string][] = [
  ["min", "Min", "Minutos"], ["pts", "Pts", "Puntos"], ["reb", "Reb", "Rebotes"], ["ast", "Ast", "Asistencias"], ["fg3", "3P", "Triples"],
  ["stl", "Rob", "Robos"], ["blk", "Tap", "Tapones"], ["tov", "Pér", "Pérdidas"],
];

export function TablaPromedios({ filas, titulo, conNota = false }: { titulo: string; conNota?: boolean; filas: { nombre: string; detalle: string; promedios: PromediosJugador }[] }) {
  return (
    <>
      <div className={`tabla-envoltura ${estilos.envoltura}`} tabIndex={0} role="region" aria-label={titulo}>
        <table className="tabla">
          <thead>
            <tr>
              <td />
              {COLUMNAS.map(([clave, corto, largo]) => <th key={clave} scope="col"><abbr title={largo}>{corto}</abbr></th>)}
              <th scope="col">Uso</th><th scope="col">Acierto</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ nombre, detalle, promedios }) => (
              <tr key={nombre}>
                <th scope="row">{nombre}<small>{detalle}</small></th>
                {COLUMNAS.map(([clave]) => <td key={clave} className="num">{decimal(promedios[clave])}</td>)}
                <td className="num">{porcentaje(promedios.usoPct)}</td><td className="num">{porcentaje(promedios.tsPct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {conNota && <p className="nota">Uso: parte de las jugadas del equipo que termina él mientras está en cancha. Acierto: eficiencia de tiro contando triples y tiros libres.</p>}
    </>
  );
}
