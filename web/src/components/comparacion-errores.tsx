import type { MetricaEstadistica } from "@/lib/contrato";
import { CORTO_ESTADISTICA } from "@/lib/etiquetas";
import { conSigno, decimal } from "@/lib/formato";
import estilos from "./comparacion-errores.module.css";

const METODOS = [
  { clave: "mae", marca: "modelo", nombre: "Este modelo" },
  { clave: "maeMultiplicativo", marca: "multiplicativo", nombre: "Multiplicativo (Excel)" },
  { clave: "maeTemporada", marca: "temporada", nombre: "Promedio de temporada" },
  { clave: "maeUltimos10", marca: "diez", nombre: "Últimos 10 juegos" },
] as const;

/** Cada fila usa como 100 el error del promedio de temporada, para comparar puntos con tapones en la misma escala. */
const relativo = (metrica: MetricaEstadistica, clave: (typeof METODOS)[number]["clave"]) => (metrica.maeTemporada > 0 ? metrica[clave] / metrica.maeTemporada : 1);

export function ComparacionErrores({ metricas }: { metricas: MetricaEstadistica[] }) {
  if (!metricas.length) return <p className="suave">Todavía no hay errores medidos.</p>;
  const todos = metricas.flatMap((metrica) => METODOS.map(({ clave }) => relativo(metrica, clave)));
  const [desde, hasta] = [Math.min(...todos) - 0.01, Math.max(...todos) + 0.01];
  const lugar = (valor: number) => `${((valor - desde) / (hasta - desde)) * 100}%`;
  return (
    <div className={estilos.errores}>
      <ul className={estilos.leyenda}>{METODOS.map(({ marca, nombre }) => <li key={marca}><i data-marca={marca} />{nombre}</li>)}</ul>
      <table className={`tabla ${estilos.tabla}`}>
        <thead>
          <tr>
            <th scope="col">Estadística</th><th scope="col" className={estilos.carril}><span className="solo-lector">Comparación</span></th><th scope="col">Modelo</th><th scope="col">Temporada</th>
            <th scope="col" className={estilos.ancha}>Últimos 10</th><th scope="col" className={estilos.ancha}>Multiplicativo</th><th scope="col">Diferencia</th>
          </tr>
        </thead>
        <tbody>
          {metricas.map((metrica) => (
            <tr key={metrica.estadistica}>
              <th scope="row">{CORTO_ESTADISTICA[metrica.estadistica]}</th>
              <td className={estilos.carril}><span className={estilos.pista} aria-hidden="true">{METODOS.toReversed().map(({ clave, marca }) => <i key={marca} data-marca={marca} style={{ left: lugar(relativo(metrica, clave)) }} />)}</span></td>
              <td className="num">{decimal(metrica.mae, 2)}</td><td className="num">{decimal(metrica.maeTemporada, 2)}</td>
              <td className={`num ${estilos.ancha}`}>{decimal(metrica.maeUltimos10, 2)}</td><td className={`num ${estilos.ancha}`}>{decimal(metrica.maeMultiplicativo, 2)}</td>
              <td className="num">{conSigno((relativo(metrica, "mae") - 1) * 100)}{"\u00a0"}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">Diferencia: cuánto menos (−) o más (+) falla el modelo que usar solo el promedio de temporada.</p>
    </div>
  );
}
