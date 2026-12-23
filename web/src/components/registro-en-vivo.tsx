import type { Rendimiento } from "@/lib/contrato";
import { NOMBRE_MERCADO } from "@/lib/etiquetas";
import { entero, porcentaje } from "@/lib/formato";
import { Medida } from "./medida";
import estilos from "./registro-en-vivo.module.css";
import { SerieUnidades } from "./serie-unidades";

const POCOS = 200;
const APUESTA = 100;

export function RegistroEnVivo({ registro }: { registro: Rendimiento["registro"] }) {
  const { liquidados, aciertos, esperada, unidades, porMercado, serie } = registro;
  const tasa = registro.tasa ?? aciertos / liquidados;
  const lempiras = unidades === null ? null : Math.round(unidades * APUESTA);
  return (
    <section className="seccion">
      <h1>Salieron {Math.round(tasa * 100)} de 100</h1>
      <Medida alta lleno={tasa * 100} linea={esperada === null ? null : esperada * 100} />
      <p className={estilos.resumen}>
        {esperada !== null && `Esperábamos ${Math.round(esperada * 100)}. `}Van {entero(aciertos)} que salieron y {entero(liquidados - aciertos)} que fallaron.
        {lempiras !== null && <> Con L{"\u00a0"}{APUESTA} en cada una irías <b className={lempiras < 0 ? "mal" : "bien"}>{lempiras < 0 ? "perdiendo" : "ganando"} L{"\u00a0"}{entero(Math.abs(lempiras))}</b>.</>}
      </p>
      <p className="suave">{liquidados < POCOS ? `Con ${entero(liquidados)} jugadas la suerte todavía pesa mucho: no saques conclusiones. ` : ""}Aquí quedan todas, también las que fallan. Nada se borra.</p>
      {serie.some((dia) => dia.unidades !== null) && <SerieUnidades serie={serie} />}
      {porMercado.length > 0 && (
        <table className={`tabla ${estilos.mercados}`}>
          <caption className={estilos.titulo}>Por mercado</caption>
          <thead><tr><th scope="col">Mercado</th><th scope="col">Picks</th><th scope="col">Ganó</th><th scope="col">Falló</th><th scope="col">Acierto</th><th scope="col">Esperado</th></tr></thead>
          <tbody>
            {porMercado.map((fila) => (
              <tr key={fila.mercado}>
                <th scope="row">{NOMBRE_MERCADO[fila.mercado]}</th><td className="num">{fila.liquidados}</td><td className="num">{fila.aciertos}</td><td className="num">{fila.liquidados - fila.aciertos}</td>
                <td className="num">{fila.liquidados ? porcentaje(fila.aciertos / fila.liquidados) : "—"}</td><td className="num">{porcentaje(fila.esperada)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
