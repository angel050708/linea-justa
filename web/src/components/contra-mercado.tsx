import { leerEstrategia, margenDeError, masExacto, type Lectura } from "@/lib/contra-mercado";
import type { ContraMercado as Datos } from "@/lib/contrato";
import { NOMBRE_MERCADO } from "@/lib/etiquetas";
import { conSigno, decimal, diaMes, entero, porcentaje } from "@/lib/formato";
import estilos from "./contra-mercado.module.css";

export function ContraMercado({ datos }: { datos: Datos }) {
  const { desde, hasta, partidos, mercados, porMercado, estrategia } = datos;
  return (
    <section className="seccion">
      <div className="encabezado">
        <h2>¿Quién sabe más, el modelo o el mercado?</h2>
        <p style={{ maxWidth: "68ch" }}><b>{responder(porMercado)}</b> Por eso el precio justo sale de lo que paga el mercado, y el modelo solo lo ajusta un poco.</p>
        <p className="nota">Medido con {entero(mercados)} precios reales de Kalshi en {entero(partidos)} partidos, del {diaMes(desde)} al {diaMes(hasta)}, que el modelo no había visto.</p>
      </div>
      {estrategia.length > 0 && <Estrategia filas={estrategia} />}
      <details className="detalle"><summary>Ver qué tan exacto es cada uno</summary><Exactitud filas={porMercado} /></details>
    </section>
  );
}

function responder(filas: Datos["porMercado"]): string {
  const ganadas = filas.filter((fila) => masExacto(fila) === "modelo").length;
  if (!ganadas) return "El mercado.";
  if (ganadas === filas.length) return "El modelo, por ahora.";
  return `Depende: el modelo fue más exacto en ${ganadas} de ${filas.length} tipos de jugada.`;
}

function Exactitud({ filas }: { filas: Datos["porMercado"] }) {
  return (
    <>
      <table className={`tabla ${estilos.exactitud}`}>
        <thead><tr><th scope="col">Jugada</th><th scope="col">Modelo solo</th><th scope="col">Mercado</th><th scope="col">Los dos juntos</th><th scope="col">Peso del modelo</th></tr></thead>
        <tbody>
          {filas.map((fila) => {
            const mejor = masExacto(fila);
            return (
              <tr key={fila.mercado}>
                <th scope="row">{NOMBRE_MERCADO[fila.mercado]}</th>
                <Error valor={fila.logLossModelo} mejor={mejor === "modelo"} /><Error valor={fila.logLossMercado} mejor={mejor === "mercado"} />
                <td className="num">{decimal(fila.logLossMezcla, 3)}</td><td className="num">{porcentaje(fila.peso)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">El número mide cuánto se equivocan las probabilidades: más bajo es mejor. En verde, el más exacto de los dos; sin verde, quedaron parejos.</p>
    </>
  );
}

function Error({ valor, mejor }: { valor: number; mejor: boolean }) {
  return <td className="num"><span className={mejor ? "bien" : undefined}>{mejor && <span className="solo-lector">más exacto: </span>}{decimal(valor, 3)}</span></td>;
}

const LECTURAS: Record<Lectura, string> = { perdida: "Pérdida clara", ganancia: "Ganancia clara", suerte: "Puede ser suerte" };

function Estrategia({ filas }: { filas: Datos["estrategia"] }) {
  const tope = Math.max(0.05, ...filas.map((fila) => Math.abs(fila.roi) + margenDeError(fila))) * 1.05;
  const lugar = (valor: number) => `${50 + (valor / tope) * 50}%`;
  return (
    <>
      <div className="encabezado">
        <h3>¿Y si hubieras apostado en todo lo que el modelo veía barato?</h3>
        <p className="suave" style={{ maxWidth: "68ch" }}>Una unidad por jugada, pagando comisión. La marca es el resultado y la barra, hasta dónde pudo llegar por suerte. Si la barra toca el cero, no demuestra nada.</p>
      </div>
      <ul className={estilos.estrategia}>
        {filas.map((fila) => (
          <li key={fila.evMinimo}>
            <span className={estilos.umbral}><b>{fila.evMinimo > 0 ? `Ventaja de ${decimal(fila.evMinimo * 100, 0)} o más` : "Cualquier ventaja"}</b><small>{entero(fila.apuestas)} apuestas, {entero(fila.aciertos)} ganadas</small></span>
            <span className={estilos.pista} aria-hidden="true">
              <i className={estilos.margen} style={{ left: lugar(fila.roi - margenDeError(fila)), right: `calc(100% - ${lugar(fila.roi + margenDeError(fila))})` }} />
              <i className={estilos.cero} />
              <i className={estilos.balon} data-hueco={fila.roi < 0 || undefined} style={{ left: lugar(fila.roi) }} />
            </span>
            <span className={estilos.lectura}>
              <b><span className="num">{conSigno(fila.roi * 100)}{"\u00a0"}%</span> <span className={estilos.masMenos}>± {decimal(margenDeError(fila) * 100)}</span></b>
              <small>{LECTURAS[leerEstrategia(fila)]}, {conSigno(fila.unidades, 0)} unidades</small>
            </span>
          </li>
        ))}
      </ul>
      <p className={estilos.escala} aria-hidden="true"><span>se pierde</span><span>0</span><span>se gana</span></p>
    </>
  );
}
