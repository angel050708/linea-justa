import { NOMBRE_POSICION } from "@/lib/etiquetas";
import { CeldaDefensa, COLUMNAS_DEFENSA } from "./celda-defensa";
import type { LadoPartido } from "./comparacion-equipos";
import estilos from "./defensa-por-posicion.module.css";

export function DefensaPorPosicion({ lados }: { lados: LadoPartido[] }) {
  return (
    <div className={estilos.lados}>
      {lados.map(({ equipo, perfil, rival }) => (
        <div key={equipo.id} className="tabla-envoltura" tabIndex={0} role="region" aria-label={`Lo que concede ${equipo.nombre}`}>
          <table className={`tabla ${estilos.tabla}`}>
            <caption><b translate="no">{equipo.nombre}</b> <span className="suave">es la defensa que enfrenta {rival.abrev}</span></caption>
            <thead><tr><td />{COLUMNAS_DEFENSA.map(([clave, nombre]) => <th key={clave} scope="col">{nombre}</th>)}</tr></thead>
            <tbody>
              {(["G", "F", "C"] as const).map((posicion) => (
                <tr key={posicion}>
                  <th scope="row">{NOMBRE_POSICION[posicion]}</th>
                  {COLUMNAS_DEFENSA.map(([clave]) => <CeldaDefensa key={clave} conValor celda={perfil.defensa.find((fila) => fila.posicion === posicion && fila.estadistica === clave)} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
