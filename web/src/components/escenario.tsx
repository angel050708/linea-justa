"use client";

import { useState } from "react";
import type { Equipo, Estadistica, Proyeccion, ProyeccionPartido, RespuestaEscenario } from "@/lib/contrato";
import { CORTO_ESTADISTICA, NOMBRE_ESTADO } from "@/lib/etiquetas";
import { conSigno, decimal, porcentaje } from "@/lib/formato";
import { esperado } from "@/lib/jugadas";
import type { JugadorPartido } from "@/lib/plantel";
import { enviar } from "./enviar";
import { aFallo, AvisoFallo, type Fallo } from "./pro";
import estilos from "./escenario.module.css";
import { Siglas } from "./siglas";

interface Props {
  partidoId: number;
  antes: ProyeccionPartido;
  proyecciones: Proyeccion[];
  jugadores: JugadorPartido[];
  equipos: [visita: Equipo, local: Equipo];
}

export function Escenario({ partidoId, antes, proyecciones, jugadores, equipos }: Props) {
  const [cambiados, setCambiados] = useState<ReadonlySet<number>>(new Set());
  const [respuesta, setRespuesta] = useState<RespuestaEscenario | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [calculando, setCalculando] = useState(false);

  function alternar(id: number) {
    const nuevos = new Set(cambiados);
    if (!nuevos.delete(id)) nuevos.add(id);
    setCambiados(nuevos);
    setRespuesta(null);
    setFallo(null);
  }

  async function recalcular() {
    const idsDe = (juega: boolean) => jugadores.filter((uno) => cambiados.has(uno.jugador.id) && uno.juega === juega).map((uno) => uno.jugador.id);
    setCalculando(true);
    setFallo(null);
    try {
      setRespuesta(await enviar<RespuestaEscenario>("/api/escenario", { partidoId, fuera: idsDe(true), juegan: idsDe(false) }));
    } catch (falla) {
      setFallo(aFallo(falla, "No se pudo recalcular."));
    } finally {
      setCalculando(false);
    }
  }

  return (
    <section id="escenario" className="seccion" aria-labelledby="titulo-escenario">
      <div className="encabezado">
        <h2 id="titulo-escenario">¿Y si no juega?</h2>
        <p className="suave">Quita o pon jugadores y mira cómo cambian el marcador y los demás. No guarda nada.</p>
      </div>
      <div className={estilos.equipos}>
        {equipos.map((equipo) => (
          <fieldset key={equipo.id}>
            <legend><Siglas equipo={equipo} /> <span className="solo-lector">jugadores que juegan</span></legend>
            {jugadores.filter((uno) => uno.jugador.equipoId === equipo.id).map(({ jugador, minutos, estado, juega }) => {
              const marcado = juega !== cambiados.has(jugador.id);
              return (
                <label key={jugador.id} className={estilos.jugador} data-cambiado={cambiados.has(jugador.id) || undefined}>
                  <input type="checkbox" checked={marcado} disabled={calculando} onChange={() => alternar(jugador.id)} />
                  <span translate="no">{jugador.nombre}</span>
                  <small>{estado === "disponible" ? `${decimal(minutos, 0)} min` : NOMBRE_ESTADO[estado]}</small>
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
      <div className={estilos.acciones}>
        <button type="button" className="boton" disabled={!cambiados.size || calculando} onClick={() => void recalcular()}>{calculando ? "Recalculando…" : "Recalcular"}</button>
        {cambiados.size > 0 && <button type="button" className="boton" data-suave disabled={calculando} onClick={() => { setCambiados(new Set()); setRespuesta(null); setFallo(null); }}>Volver al original</button>}
      </div>
      <div aria-live="polite">
        {fallo && <AvisoFallo fallo={fallo} titulo="No se recalculó." />}
        {respuesta && <Comparacion antes={antes} despues={respuesta.proyeccion} viejas={proyecciones} nuevas={respuesta.proyecciones} equipos={equipos} />}
      </div>
    </section>
  );
}

interface PropsComparacion {
  antes: ProyeccionPartido;
  despues: ProyeccionPartido;
  viejas: Proyeccion[];
  nuevas: Proyeccion[];
  equipos: Props["equipos"];
}

function Comparacion({ antes: proyeccionAntes, despues: proyeccionDespues, viejas, nuevas, equipos: [visita, local] }: PropsComparacion) {
  const [estadistica, setEstadistica] = useState<Estadistica>("pts");
  const [antes, despues] = [esperado(proyeccionAntes), esperado(proyeccionDespues)];
  const filas: [string, number, number, (valor: number) => string][] = [
    [`Puntos de ${visita.abrev}`, antes.puntosVisita, despues.puntosVisita, decimal],
    [`Puntos de ${local.abrev}`, antes.puntosLocal, despues.puntosLocal, decimal],
    [`Gana ${local.abrev}`, antes.probLocal, despues.probLocal, porcentaje],
  ];
  return (
    <div className={estilos.comparacion}>
      <table className="tabla">
        <caption>El partido</caption>
        <thead><tr><td /><th scope="col">Antes</th><th scope="col">Después</th><th scope="col">Cambio</th></tr></thead>
        <tbody>
          {filas.map(([nombre, viejo, nuevo, formato]) => (
            <tr key={nombre}>
              <th scope="row">{nombre}</th><td className="num">{formato(viejo)}</td><td className="num"><b>{formato(nuevo)}</b></td>
              <td className="num">{formato === porcentaje ? `${conSigno((nuevo - viejo) * 100, 0)}\u00a0%` : conSigno(nuevo - viejo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="tabla">
        <caption>
          <label>Quiénes cambian más en <select value={estadistica} onChange={(evento) => setEstadistica(evento.target.value as Estadistica)}>
            {(["pts", "reb", "ast", "fg3", "pra"] as const).map((clave) => <option key={clave} value={clave}>{CORTO_ESTADISTICA[clave]}</option>)}
          </select></label>
        </caption>
        <thead><tr><th scope="col">Jugador</th><th scope="col">Antes</th><th scope="col">Después</th><th scope="col">Cambio</th></tr></thead>
        <tbody>
          {mayoresCambios(viejas, nuevas, estadistica).map(({ jugador, viejo, nuevo }) => (
            <tr key={jugador.id}>
              <th scope="row" translate="no">{jugador.nombre}</th>
              <td className="num">{viejo === null ? "fuera" : decimal(viejo)}</td><td className="num"><b>{nuevo === null ? "fuera" : decimal(nuevo)}</b></td>
              <td className="num">{conSigno((nuevo ?? 0) - (viejo ?? 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function mayoresCambios(viejas: Proyeccion[], nuevas: Proyeccion[], estadistica: Estadistica) {
  const indexar = (lista: Proyeccion[]) => new Map(lista.filter((una) => una.estadistica === estadistica && una.probJugar > 0).map((una) => [una.jugador.id, una]));
  const [antes, despues] = [indexar(viejas), indexar(nuevas)];
  return [...new Map([...antes, ...despues]).values()]
    .map(({ jugador }) => ({ jugador, viejo: antes.get(jugador.id)?.media ?? null, nuevo: despues.get(jugador.id)?.media ?? null }))
    .sort((a, b) => Math.abs((b.nuevo ?? 0) - (b.viejo ?? 0)) - Math.abs((a.nuevo ?? 0) - (a.viejo ?? 0)))
    .slice(0, 8);
}
