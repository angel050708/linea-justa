import type { Estado } from "@/lib/contrato";
import { diaMes, fechaHora } from "@/lib/formato";
import { Balon } from "./cien-puntos";
import estilos from "./estado-datos.module.css";

export function EstadoDatos({ estado }: { estado: Estado }) {
  const { texto, llenado } = describirCorrida(estado);
  return (
    <details className={estilos.estado}>
      <summary>
        <span><Balon llenado={llenado} />{texto}</span>
        <span><Balon llenado={estado.cuotasActualizadas ? 1 : 0} />{estado.cuotasActualizadas ? `Precios vistos ${fechaHora(estado.cuotasActualizadas)}${estado.propsConCuotas ? "" : ", solo de partidos"}` : "Aún no hay precios de las casas"}</span>
      </summary>
      <dl>
        <div><dt>Resultados hasta</dt><dd>{estado.datosHasta ? diaMes(estado.datosHasta) : "sin datos"}</dd></div>
        <div><dt>Próxima corrida</dt><dd>{estado.proximaCorrida ? fechaHora(estado.proximaCorrida) : "sin programar"}</dd></div>
        <div><dt>Versión del modelo</dt><dd>{estado.versionModelo ?? "sin entrenar"}</dd></div>
        <div><dt>Entrenado</dt><dd>{estado.entrenadoEn ? fechaHora(estado.entrenadoEn) : "nunca"}</dd></div>
        {estado.fuentes.map((fuente) => <div key={fuente.nombre}><dt>{fuente.nombre}</dt><dd>{fuente.actualizada ? fechaHora(fuente.actualizada) : "sin descargar"}</dd></div>)}
      </dl>
    </details>
  );
}

function describirCorrida({ ultimaCorrida: corrida }: Estado): { texto: string; llenado: number } {
  if (!corrida) return { texto: "El modelo aún no ha corrido", llenado: 0 };
  if (corrida.estado === "en_curso") return { texto: `Calculando desde ${fechaHora(corrida.inicio)}`, llenado: 0.5 };
  if (corrida.estado === "error") return { texto: `La última corrida falló, ${fechaHora(corrida.inicio)}`, llenado: 0 };
  return { texto: `Proyecciones del ${fechaHora(corrida.fin ?? corrida.inicio)}`, llenado: 1 };
}
