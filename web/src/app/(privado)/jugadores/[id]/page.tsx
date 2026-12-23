import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FallaApi } from "@/components/aviso";
import { ComoViene } from "@/components/como-viene";
import { EscaleraPrecios } from "@/components/escalera-precios";
import { FilaPick } from "@/components/fila-pick";
import { HistorialJugador } from "@/components/historial-jugador";
import { PortadaJugador } from "@/components/portada-jugador";
import { MasEnPro } from "@/components/pro";
import { ProximasProyecciones } from "@/components/proximas-proyecciones";
import { TablaPromedios } from "@/components/tabla-promedios";
import { tonoEquipo } from "@/lib/color";
import type { JugadorDetalle } from "@/lib/contrato";
import { intentar, obtenerCuotasCompletas, obtenerEquipos, obtenerJornada, obtenerJugador, obtenerPartidoVivo, obtenerPicks } from "@/lib/datos";
import { esquemaId } from "@/lib/esquemas";
import { NOMBRE_ESTADO } from "@/lib/etiquetas";
import { decimal, plural } from "@/lib/formato";
import { enfrentamientoDe } from "@/lib/jugadas";
import { prepararPicks } from "@/lib/pagina";
import { yaEmpezo } from "@/lib/vivo";
import marco from "../../marco.module.css";

interface Props {
  params: Promise<{ id: string }>;
}

async function cargar(params: Props["params"]) {
  const id = esquemaId.safeParse((await params).id);
  if (!id.success) notFound();
  const jugador = await intentar(obtenerJugador(id.data));
  if (!jugador.ok && jugador.falla === "no_encontrado") notFound();
  return jugador;
}

/** El modelo proyecta la jornada actual y la siguiente. */
async function proximosPartidos() {
  const hoy = await intentar(obtenerJornada());
  if (!hoy.ok) return { fecha: null, partidos: [] };
  const siguiente = [...hoy.datos.fechas].sort().find((fecha) => fecha > hoy.datos.fecha);
  const manana = siguiente ? await intentar(obtenerJornada(siguiente)) : undefined;
  return { fecha: hoy.datos.fecha, partidos: [...hoy.datos.partidos, ...(manana?.ok ? manana.datos.partidos : [])] };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const jugador = await cargar(params);
  return { title: jugador.ok ? jugador.datos.jugador.nombre : "Jugador" };
}

export default async function Jugador({ params }: Props) {
  const intento = await cargar(params);
  if (!intento.ok) return <FallaApi falla={intento.falla} que="el jugador" />;
  const detalle = intento.datos;
  const { jugador, equipo, estado, motivo, partidos, rivales, proximas, temporada, ultimos10 } = detalle;
  const [equipos, cercanos, cuotas] = await Promise.all([obtenerEquipos(), proximosPartidos(), intentar(obtenerCuotasCompletas({ jugadorId: String(jugador.id) }))]);
  const suyo = cercanos.partidos.find((partido) => [partido.local.id, partido.visita.id].includes(equipo.id));
  const [vivo, publicados] = await Promise.all([
    suyo && yaEmpezo(suyo.inicio) ? intentar(obtenerPartidoVivo(suyo.id)) : null,
    cercanos.fecha ? intentar(obtenerPicks(cercanos.fecha)) : null,
  ]);
  const suyas = publicados?.ok ? await prepararPicks(publicados.datos.picks.filter((pick) => pick.jugador?.id === jugador.id)) : [];
  const rival = suyo && rivales.find(({ equipoId }) => equipoId === (suyo.local.id === equipo.id ? suyo.visita.id : suyo.local.id));
  const siglas = Object.fromEntries([...equipos].map(([id, uno]) => [id, uno.abrev]));
  const agenda = Object.fromEntries(cercanos.partidos.map((partido) => [partido.id, { inicio: partido.inicio, enfrentamiento: enfrentamientoDe(partido) }]));
  const visibles = proximas.filter((una) => agenda[una.partidoId]);
  const tono = tonoEquipo(equipo);
  return (
    <>
      <PortadaJugador jugador={jugador} equipo={equipo} posicion={POSICION[jugador.posicion]} temporada={temporada} vivo={vivo?.ok ? vivo.datos : null}>
        {estado !== "disponible" && <span>{NOMBRE_ESTADO[estado]}{motivo && `: ${motivo.toLowerCase()}`}</span>}
      </PortadaJugador>
      <div className={marco.marco}>
        <div>
          {partidos.length > 0 && <div className={marco.bloque}><HistorialJugador partidos={partidos} siglas={siglas} tono={tono} lineas={Object.fromEntries(proximas.map((una) => [una.estadistica, una.lineaReferencia]))} /></div>}
          <section className={marco.bloque}>
            <h2>Próximo partido</h2>
            <ProximasProyecciones proximas={visibles} agenda={agenda} equipo={equipo} />
          </section>
          {cuotas.ok && cuotas.datos.lineas.length > 0 && (
            <section className={marco.bloque}>
              <h2>Lo que pagan las casas</h2>
              <MasEnPro cantidad={cuotas.datos.bloqueadas} que="precios suyos" />
              <EscaleraPrecios lineas={cuotas.datos.lineas} casas={cuotas.datos.casas} rivales={{}} />
            </section>
          )}
        </div>
        <div className={marco.lado}>
          {suyas.length > 0 && (
            <section className={marco.bloque}>
              <h2>Sus jugadas de hoy</h2>
              <ul>{suyas.map((pick) => <FilaPick key={pick.pick.id} jugadaPick={pick} angosta />)}</ul>
            </section>
          )}
          {ultimos10.juegos > 0 && temporada.juegos > ultimos10.juegos && (
            <section className={marco.bloque}>
              <h2>Cómo viene</h2>
              <p className="suave">El color son sus últimos 10; la línea, su temporada.</p>
              <ComoViene temporada={temporada} ultimos={ultimos10} tono={tono} />
            </section>
          )}
          {rival && (
            <section className={marco.bloque}>
              <h2>Contra <span translate="no">{equipos.get(rival.equipoId)?.nombre}</span></h2>
              <p>En {plural(rival.juegos, "juego", "juegos")} promedia <b>{decimal(rival.promedios.pts)}</b> puntos, <b>{decimal(rival.promedios.reb)}</b> rebotes y <b>{decimal(rival.promedios.ast)}</b> asistencias. Son pocos: no te fíes mucho de esto.</p>
            </section>
          )}
        </div>
      </div>
      <div className="pagina">
        <section className="seccion">
          <h2>Promedios</h2>
          <TablaPromedios filas={promediosDe(detalle)} titulo="Promedios por partido" conNota />
        </section>
        {rivales.length > 0 && (
          <details className="detalle">
            <summary>Ver contra cada rival</summary>
            <TablaPromedios titulo="Promedios contra cada rival" filas={[...rivales].sort((a, b) => b.juegos - a.juegos).map((uno) => ({ nombre: siglas[uno.equipoId] ?? "Otro", detalle: plural(uno.juegos, "juego", "juegos"), promedios: uno.promedios }))} />
          </details>
        )}
      </div>
    </>
  );
}

/** La fuente solo distingue tres posiciones. */
const POSICION = { G: "Base o escolta", F: "Alero", C: "Pívot" } as const;

const promediosDe = ({ temporada, ultimos10, casa, fuera }: JugadorDetalle) =>
  ([["Temporada", temporada], ["Últimos 10", ultimos10], ["En casa", casa], ["De visita", fuera]] as const)
    .filter(([, promedios]) => promedios.juegos > 0)
    .map(([nombre, promedios]) => ({ nombre, detalle: plural(promedios.juegos, "juego", "juegos"), promedios }));
