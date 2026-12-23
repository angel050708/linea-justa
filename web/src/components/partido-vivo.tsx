"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import marco from "@/app/(privado)/marco.module.css";
import { tonoEquipo } from "@/lib/color";
import type { Equipo, JugadorVivo, PartidoVivoDetalle } from "@/lib/contrato";
import { entero } from "@/lib/formato";
import { enJuego, hayQueSeguir, loQueNecesita, momento, momentoCorto, nombrePeriodo, periodoCorto, racha } from "@/lib/vivo";
import { Compartir } from "./compartir";
import { Franja } from "./franja";
import { Medida } from "./medida";
import { LasTuyas, type Tonos } from "./mis-boletas";
import { ModoTele } from "./modo-tele";
import estilos from "./partido-vivo.module.css";
import { useVivo } from "./usar-vivo";

export function PartidoEnVivo({ inicial }: { inicial: PartidoVivoDetalle }) {
  const partido = useVivo(inicial, `/api/vivo/${inicial.partidoId}`, (uno) => hayQueSeguir([uno]));
  const { partidoId, local, visita, marcador, probLocal, posesion, porPeriodo, jugadores, jugadas, ultimaJugada, atrasado } = partido;
  const jugando = enJuego(partido);
  const tonos: Tonos = { [local.id]: { tono: tonoEquipo(local) }, [visita.id]: { tono: tonoEquipo(visita) } };
  const corrida = jugando ? racha(jugadas) : null;
  const bando = (equipo: Equipo, puntos: number | undefined) => ({ nombre: equipo.nombre, tono: tonoEquipo(equipo), puntos: puntos ?? null });
  return (
    <>
      <h1 className="solo-lector">{visita.nombre} en {local.nombre}</h1>
      <ModoTele
        marcador={(
          <Franja grande estado={jugando ? "en_vivo" : partido.estado === "final" ? "final" : "programado"} momento={momentoCorto(partido)} {...{ visita, local, marcador, probLocal, posesion }}>
            <Cuartos partido={partido} clase={`solo-ancho ${estilos.enPanel}`} />
            {jugando && <p className={`solo-ancho ${estilos.ultima}`}>{ultimaJugada}</p>}
          </Franja>
        )}
      >
        {marcador && <Compartir tarjeta={{ tipo: "partido", visita: bando(visita, marcador.visita), local: bando(local, marcador.local), momento: momento(partido), probLocal: jugando ? probLocal : null }} />}
      </ModoTele>
      {marcador && <p className="solo-lector" aria-live="polite" aria-atomic="true">{visita.nombre} {marcador.visita}, {local.nombre} {marcador.local}</p>}
      {jugando && (
        <p className={estilos.abajo}>
          {corrida && <><b><span translate="no">{partido[corrida.lado].nombre}</span> lleva {corrida.puntos} puntos seguidos.</b> </>}
          {loQueNecesita(partido)}{atrasado && <b> El dato llega atrasado.</b>}
        </p>
      )}
      <div className={marco.marco}>
        <div>
          {jugando && <Terminan partido={partido} />}
          {jugadores.length > 0 && (
            <section className={`${marco.bloque} ${estilos.cajas}`} aria-label="Jugador por jugador">
              {[visita, local].map((equipo) => <Caja key={equipo.id} equipo={equipo} jugadores={jugadores.filter((uno) => uno.jugador.equipoId === equipo.id)} jugando={jugando} />)}
            </section>
          )}
        </div>
        <div className={marco.lado}>
          <div className={marco.bloque} data-tuyas><LasTuyas tonos={tonos} partidoId={partidoId} titulo="Las tuyas aquí" /></div>
          {porPeriodo.length > 0 && <section className={`${marco.bloque} solo-telefono`}><h2>Por cuarto</h2><Cuartos partido={partido} /></section>}
          {jugadas.length > 0 && <Relato partido={partido} />}
        </div>
      </div>
    </>
  );
}

function Cuartos({ partido: { visita, local, porPeriodo, marcador }, clase = "" }: { partido: PartidoVivoDetalle; clase?: string }) {
  if (!porPeriodo.length) return null;
  return (
    <table className={`${estilos.cuartos} ${clase}`}>
      <caption className="solo-lector">Puntos por cuarto</caption>
      <thead><tr><th scope="col"><span className="solo-lector">Equipo</span></th>{porPeriodo.map(({ periodo }) => <th key={periodo} scope="col">{periodoCorto(periodo)}</th>)}<th scope="col">Total</th></tr></thead>
      <tbody>
        {([[visita, "visita"], [local, "local"]] as const).map(([equipo, lado]) => (
          <tr key={equipo.id}><th scope="row" translate="no">{equipo.nombre}</th>{porPeriodo.map((uno) => <td key={uno.periodo}>{uno[lado]}</td>)}<td>{marcador?.[lado]}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

const CUANTOS = 6;

function Terminan({ partido: { jugadores, visita, local } }: { partido: PartidoVivoDetalle }) {
  const lista = jugadores.flatMap((uno) => (uno.proyeccion ? [{ ...uno, final: uno.proyeccion.pts }] : [])).sort((a, b) => b.final - a.final).slice(0, CUANTOS);
  if (!lista.length) return null;
  const tope = Math.max(...lista.map(({ final, pts }) => Math.max(final, pts)), 1) * 1.02;
  return (
    <section className={marco.bloque}>
      <h2>Con cuántos terminan</h2>
      <p className="suave">El color es lo que llevan. La raya punteada, donde acabarían.</p>
      <ul className={estilos.terminan}>
        {lista.map(({ jugador, pts, final }) => (
          <li key={jugador.id}>
            <p><b translate="no">{jugador.nombre}</b><span><b>{pts}</b> de unos <b>{entero(final)}</b></span></p>
            <Medida espera lleno={(pts / tope) * 100} linea={(final / tope) * 100} tono={tonoEquipo(jugador.equipoId === local.id ? local : visita)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const MUCHAS_FALTAS = 4;

function Caja({ equipo, jugadores, jugando }: { equipo: Equipo; jugadores: JugadorVivo[]; jugando: boolean }) {
  // La fuente no siempre dice quién está en cancha: sin ese dato no se inventa una banca.
  const seSabe = jugando && jugadores.some((uno) => uno.enCancha);
  const orden = [...jugadores].sort((a, b) => (seSabe ? Number(b.enCancha) - Number(a.enCancha) : 0) || b.pts - a.pts);
  return (
    <div className="tabla-envoltura" tabIndex={0} role="region" aria-label={`Estadísticas de ${equipo.nombre}`}>
      <table className={estilos.caja}>
        <caption translate="no">{equipo.nombre}</caption>
        <thead><tr><th scope="col">{seSabe ? "En cancha" : "Jugador"}</th><th scope="col">Pts</th><th scope="col">Reb</th><th scope="col">Ast</th><th scope="col">Tiros</th><th scope="col">3P</th><th scope="col">Min</th><th scope="col">Faltas</th></tr></thead>
        <tbody>
          {orden.map((uno) => (
            <tr key={uno.jugador.id} data-banca={(seSabe && !uno.enCancha) || undefined}>
              <th scope="row"><Link href={`/jugadores/${uno.jugador.id}`} translate="no">{uno.jugador.nombre}</Link>{seSabe && !uno.enCancha && " (banca)"}</th>
              <td>{uno.pts}</td><td>{uno.reb}</td><td>{uno.ast}</td><td>{uno.tirosMetidos}/{uno.tirosIntentados}</td><td>{uno.fg3}</td><td>{entero(uno.min)}</td>
              <td className={uno.faltas >= MUCHAS_FALTAS ? "mal" : undefined}>{uno.faltas}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Relato({ partido: { jugadas, visita, local } }: { partido: PartidoVivoDetalle }) {
  return (
    <section className={marco.bloque}>
      <h2>Lo que va pasando</h2>
      <ol className={estilos.relato} tabIndex={0} aria-label="Últimas jugadas, la más nueva primero">
        {jugadas.map((una, i) => {
          const antes = jugadas[i + 1];
          // Muchas jugadas llegan sin equipo; las que anotan lo dicen con el marcador.
          const anota = antes && (una.local > antes.local ? local : una.visita > antes.visita ? visita : undefined);
          const equipo = [visita, local].find(({ id }) => id === una.equipoId) ?? anota;
          const puntos = antes && una.local + una.visita > antes.local + antes.visita;
          return (
            <li key={una.orden} data-puntos={puntos || undefined} style={equipo && ({ "--tono": tonoEquipo(equipo) } as CSSProperties)}>
              <i /><b>{una.visita}-{una.local}</b><p>{una.texto}<small>{nombrePeriodo(una.periodo)}, {una.reloj}</small></p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
