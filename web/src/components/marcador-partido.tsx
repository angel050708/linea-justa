import type { PartidoDetalle } from "@/lib/contrato";
import { decimal, fechaHora, hora, mayuscula, porcentaje } from "@/lib/formato";
import { esperado } from "@/lib/jugadas";
import { Franja } from "./franja";
import estilos from "./marcador-partido.module.css";

/** El partido antes de jugarse: quién ganaría, con qué marcador, y qué dice el modelo contra el mercado. */
export function MarcadorPartido({ partido, conFranja = true }: { partido: PartidoDetalle; conFranja?: boolean }) {
  const { local, visita, proyeccion, mercado, equipos } = partido;
  const final = proyeccion && esperado(proyeccion);
  const puntos = final && `${decimal(final.puntosVisita, 0)} a ${decimal(final.puntosLocal, 0)}`;
  const juntos = proyeccion?.final;
  return (
    <header>
      {conFranja && (
        <>
          <h1 className="solo-lector">{visita.nombre} en {local.nombre}</h1>
          <Franja grande visita={visita} local={local} marcador={null} estado="programado" momento={hora(partido.inicio)} probLocal={final?.probLocal ?? null}>
            {puntos && <span className={`solo-ancho ${estilos.espera}`}>Se espera<b>{puntos}</b></span>}
          </Franja>
        </>
      )}
      <div className={estilos.lectura}>
        <p>{mayuscula(fechaHora(partido.inicio))} <span translate="no">{visita.nombre}</span> llega {equipos.visita.victorias}-{equipos.visita.derrotas} y <span translate="no">{local.nombre}</span>, {equipos.local.victorias}-{equipos.local.derrotas}.{puntos && <> Se espera <b>{puntos}</b>.</>}</p>
        {proyeccion && final && (
          <table className="tabla">
            <caption className="solo-lector">Modelo contra mercado</caption>
            <thead><tr><td /><th scope="col">Modelo solo</th><th scope="col">Mercado</th>{juntos && <th scope="col">Juntos</th>}</tr></thead>
            <tbody>
              <tr><th scope="row">Gana {local.nombre}</th><td className="num">{porcentaje(proyeccion.probLocal)}</td><td className="num">{mercado?.probLocalSinMargen == null ? "sin dato" : porcentaje(mercado.probLocalSinMargen)}</td>{juntos && <td className="num">{porcentaje(final.probLocal)}</td>}</tr>
              <tr><th scope="row">Puntos entre los dos</th><td className="num">{decimal(proyeccion.total)}</td><td className="num">{mercado?.total == null ? "sin dato" : decimal(mercado.total)}</td>{juntos && <td className="num">{decimal(final.total)}</td>}</tr>
            </tbody>
          </table>
        )}
        {proyeccion && !juntos && <p className="nota">No hay precios de este partido: lo proyectado sale solo del modelo, que por sí solo pierde contra el mercado.</p>}
      </div>
    </header>
  );
}
