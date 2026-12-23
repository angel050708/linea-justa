import { Aviso, FallaApi } from "@/components/aviso";
import { ComparacionErrores } from "@/components/comparacion-errores";
import { ContraMercado } from "@/components/contra-mercado";
import { GraficaCalibracion } from "@/components/grafica-calibracion";
import { RegistroEnVivo } from "@/components/registro-en-vivo";
import { UltimasCerradas } from "@/components/ultimas-cerradas";
import { intentar, obtenerPicks, obtenerRendimiento } from "@/lib/datos";
import { decimal, entero, porcentaje } from "@/lib/formato";
import { prepararPicks } from "@/lib/pagina";
import marco from "../marco.module.css";

export const metadata = { title: "Aciertos y fallos" };

const DIAS_A_LA_VISTA = 3;

export default async function Rendimiento() {
  const respuesta = await intentar(obtenerRendimiento());
  if (!respuesta.ok) return <FallaApi falla={respuesta.falla} que="el rendimiento" />;
  const { registro, validacion, contraMercado } = respuesta.datos;
  const fechas = registro.serie.map(({ fecha }) => fecha).sort().slice(-DIAS_A_LA_VISTA).reverse();
  const dias = await Promise.all(fechas.map(async (fecha) => {
    const picks = await intentar(obtenerPicks(fecha));
    return { fecha, picks: picks.ok ? await prepararPicks(picks.datos.picks.filter(({ resultado }) => resultado !== "pendiente")) : [] };
  }));
  return (
    <>
      <div className={marco.marco}>
        <div>
          <div className={marco.bloque}>
            {registro.liquidados > 0
              ? <RegistroEnVivo registro={registro} />
              : <><h1>Aciertos y fallos</h1><p className="suave">Todavía no termina ningún partido con una jugada publicada. Aquí quedan todas, también las que fallen. Nada se borra.</p></>}
          </div>
          {dias.some(({ picks }) => picks.length > 0) && <div className={marco.bloque}><UltimasCerradas dias={dias} /></div>}
        </div>
        <div className={marco.lado}><div className={marco.bloque}>{contraMercado && <ContraMercado datos={contraMercado} />}</div></div>
      </div>
      <div className="pagina">
        {validacion
          ? (
            <details className="detalle">
              <summary>Cómo medimos el modelo</summary>
              <div className="pagina" style={{ paddingInline: 0 }}>
                <section className="seccion">
                  <h2>Cuando dice 60 %, ¿pasa 60 de cada 100?</h2>
                  <p className="suave">Se midió <Temporadas lista={validacion.temporadas} />, siempre prediciendo partidos que el modelo no había visto.</p>
                  <GraficaCalibracion puntos={validacion.calibracion} />
                </section>
                <section className="seccion">
                  <h2>Por cuánto se equivoca</h2>
                  <p className="suave">Error promedio por partido, comparado con tres métodos simples. Más a la izquierda es mejor.</p>
                  <ComparacionErrores metricas={validacion.porEstadistica} />
                </section>
                {validacion.partido && (
                  <section className="seccion">
                    <h2>Resultados de partido</h2>
                    <p style={{ maxWidth: "68ch" }}>
                      En {entero(validacion.partido.juegos)} partidos acertó al ganador el <b className="num">{porcentaje(validacion.partido.aciertoGanador, 1)}</b> de las veces. En promedio falló la diferencia por <b className="num">{decimal(validacion.partido.maeMargen)}</b> puntos y el total por <b className="num">{decimal(validacion.partido.maeTotal)}</b>.
                    </p>
                  </section>
                )}
              </div>
            </details>
          )
          : <Aviso titulo="El modelo aún no tiene validación">Aparece al terminar el primer entrenamiento.</Aviso>}
      </div>
    </>
  );
}

function Temporadas({ lista }: { lista: string[] }) {
  const [primera, ultima] = [lista[0], lista.at(-1)];
  if (!primera || primera === ultima) return <>en {primera ?? "temporadas pasadas"}</>;
  return <>de <span className="num">{primera}</span> a <span className="num">{ultima}</span></>;
}
