import type { Equipo, JugadorBreve, Lado, LineaCuota, Mercado, PartidoDetalle, PartidoResumen, PeticionParlay, Pick, Proyeccion, ProyeccionPartido } from "./contrato";
import { tonoEquipo } from "./color";
import { NOMBRE_ESTADISTICA, esEstadistica } from "./etiquetas";
import { linea as textoLinea, lineaConSigno } from "./formato";
import { yaEmpezo } from "./vivo";
import { inclinar, normalDiscreta, valorEsperado, EV_MINIMO, type Distribucion, type Sentido } from "./probabilidad";

export type Pata = PeticionParlay["patas"][number];
type Rivales = Record<"local" | "visita", string>;

/** Todo lo que el explorador necesita para dibujar y volver a calcular una jugada en el navegador. */
export interface Jugada {
  partidoId: number;
  jugadorId: number | null;
  mercado: Mercado;
  sujeto: string;
  enfrentamiento: string;
  inicio: string;
  rivales: Rivales;
  distribucion: Distribucion;
  /** Punto de corte en el eje de la distribución. En hándicap el eje es el margen del local. */
  umbral: number;
  sentido: Sentido;
  /** Nadie publica precio: la distribución es solo del modelo y así, solo, pierde contra el mercado. */
  soloModelo: boolean;
  equipo?: Ficha | null;
}
/** Lo que lleva el cuadro de color de una jugada. */
export interface Ficha { abrev: string; tono: string; dorsal?: string | null }
/** Lo común entre un pick publicado y una línea con precios. */
type Evaluada = globalThis.Pick<Pick, "partidoId" | "inicio" | "enfrentamiento" | "jugador" | "equipoId" | "mercado" | "lado" | "linea" | "probMercado" | "probFinal" | "cuotaMinima">;
export interface Preparada {
  apuesta: string;
  enfrentamiento: string;
  rivales: Rivales;
  /** Null en los totales, que son de los dos. */
  equipo: Ficha | null;
  /** Null si el partido no trae la distribución: se muestran solo los números publicados. */
  jugada: Jugada | null;
  evMinimo: number;
  /** El partido ya empezó: el precio publicado puede no existir ya. */
  empezado: boolean;
}
export type JugadaPick = Preparada & { pick: Pick };
export type JugadaCuota = Preparada & { cuota: LineaCuota };

/** La ficha de una jugada: la de su equipo, con el dorsal si es de un jugador. Null si es de los dos equipos. */
export function fichaDe({ jugador, equipoId }: { jugador: JugadorBreve | null; equipoId: number | null }, equipos: Record<number, Ficha>): Ficha | null {
  const equipo = equipos[jugador?.equipoId ?? equipoId ?? 0];
  return equipo ? { ...equipo, dorsal: jugador?.dorsal } : null;
}

export const enfrentamientoDe = (partido: { local: Equipo; visita: Equipo }) => `${partido.visita.abrev} en ${partido.local.abrev}`;
const rivalesDe = (partido: { local: Equipo; visita: Equipo }): Rivales => ({ local: partido.local.abrev, visita: partido.visita.abrev });

export function describirApuesta({ mercado, lado, linea }: { mercado: Mercado; lado: Lado; linea: number | null }, rivales: Rivales): string {
  if (mercado === "ganador" || mercado === "handicap") {
    const equipo = lado === "visita" ? rivales.visita : rivales.local;
    return mercado === "ganador" || linea === null ? `Gana ${equipo}` : `${equipo} ${lineaConSigno(linea)}`;
  }
  const unidad = mercado === "total" ? "puntos entre los dos" : NOMBRE_ESTADISTICA[mercado];
  return `${lado === "menos" ? "Menos" : "Más"} de ${textoLinea(linea ?? 0)} ${unidad}`;
}

/** Vuelve del eje del explorador a la jugada como la entiende la API. */
export function pataDe({ partidoId, jugadorId, mercado }: Jugada, umbral: number, sentido: Sentido): Pata {
  const base = { partidoId, jugadorId, mercado };
  const deLocal = sentido === "mas";
  if (mercado === "ganador") return { ...base, lado: deLocal ? "local" : "visita", linea: null };
  if (mercado === "handicap") return { ...base, lado: deLocal ? "local" : "visita", linea: (deLocal ? -umbral : umbral) || 0 };
  return { ...base, lado: sentido, linea: umbral };
}

function corteDe({ mercado, lado, linea }: Evaluada | Pata): { umbral: number; sentido: Sentido } {
  if (mercado === "ganador") return { umbral: 0, sentido: lado === "visita" ? "menos" : "mas" };
  if (mercado === "handicap") return lado === "visita" ? { umbral: linea ?? 0, sentido: "menos" } : { umbral: -(linea ?? 0) || 0, sentido: "mas" };
  return { umbral: linea ?? 0, sentido: lado === "menos" ? "menos" : "mas" };
}

/** Lo que se espera del partido: con el mercado incorporado si hay precios; si no, lo que diga el modelo. */
export function esperado({ margen, total, probLocal, final }: ProyeccionPartido) {
  const mejor = final ?? { margen, total, probLocal };
  return { ...mejor, puntosLocal: (mejor.total + mejor.margen) / 2, puntosVisita: (mejor.total - mejor.margen) / 2 };
}
const distribucionMargen = (proyeccion: ProyeccionPartido) => normalDiscreta(esperado(proyeccion).margen, proyeccion.sigmaMargen, { sinCero: true });
const distribucionTotal = (proyeccion: ProyeccionPartido) => normalDiscreta(esperado(proyeccion).total, proyeccion.sigmaTotal, { minimo: 0, sinCero: false });

export function distribucionDePata(pata: Evaluada | Pata, partido: PartidoDetalle) {
  const corte = corteDe(pata);
  if (esEstadistica(pata.mercado)) {
    const jugadorId = "jugador" in pata ? pata.jugador?.id : pata.jugadorId;
    const proyeccion = partido.proyecciones.find((una) => una.jugador.id === jugadorId && una.estadistica === pata.mercado);
    return proyeccion ? { ...corte, distribucion: { minimo: 0, pmf: proyeccion.pmf } } : null;
  }
  if (!partido.proyeccion) return null;
  return { ...corte, distribucion: pata.mercado === "total" ? distribucionTotal(partido.proyeccion) : distribucionMargen(partido.proyeccion) };
}

const aligerar = ({ minimo, pmf }: Distribucion): Distribucion => ({ minimo, pmf: pmf.map((p) => Number(p.toFixed(6))) });

export function jugadaDeProyeccion(proyeccion: Proyeccion, partido: { inicio: string; enfrentamiento: string }, equipo?: Jugada["equipo"]): Jugada {
  return {
    partidoId: proyeccion.partidoId, jugadorId: proyeccion.jugador.id, mercado: proyeccion.estadistica, sujeto: proyeccion.jugador.nombre,
    ...partido, rivales: { local: "", visita: "" }, distribucion: aligerar({ minimo: 0, pmf: proyeccion.pmf }),
    umbral: proyeccion.lineaReferencia, sentido: proyeccion.probMas >= 0.5 ? "mas" : "menos", soloModelo: !proyeccion.conMercado, equipo,
  };
}

type Partido = PartidoResumen | PartidoDetalle | undefined;

function preparar(una: Evaluada, partido: Partido): Preparada {
  const [visita = "la visita", local = "el local"] = una.enfrentamiento.split(/\s+(?:@|vs\.?|en)\s+/i);
  const rivales = partido ? rivalesDe(partido) : { local, visita };
  const enfrentamiento = partido ? enfrentamientoDe(partido) : una.enfrentamiento;
  const publicado = { gana: una.probFinal, nula: 0, pierde: 1 - una.probFinal };
  const equipoId = una.jugador?.equipoId ?? una.equipoId;
  const suyo = partido && [partido.local, partido.visita].find((equipo) => equipo.id === equipoId);
  const equipo = suyo ? { abrev: suyo.abrev, tono: tonoEquipo(suyo), dorsal: una.jugador?.dorsal } : null;
  const base = {
    enfrentamiento, rivales, equipo, apuesta: describirApuesta(una, rivales), empezado: yaEmpezo(una.inicio),
    evMinimo: Math.max(0, valorEsperado(publicado, una.cuotaMinima)) || EV_MINIMO,
  };
  const corte = partido && "proyecciones" in partido ? distribucionDePata(una, partido) : null;
  if (!corte) return { ...base, jugada: null };
  return {
    ...base,
    jugada: {
      partidoId: una.partidoId, jugadorId: una.jugador?.id ?? null, mercado: una.mercado, inicio: una.inicio, enfrentamiento, rivales,
      sujeto: una.jugador?.nombre ?? enfrentamiento, umbral: corte.umbral, sentido: corte.sentido, soloModelo: una.probMercado === null, equipo,
      distribucion: aligerar(inclinar(corte.distribucion, corte.umbral, corte.sentido, una.probFinal)),
    },
  };
}
export const prepararPick = (pick: Pick, partido: Partido): JugadaPick => ({ ...preparar(pick, partido), pick });
export const prepararCuota = (cuota: LineaCuota, partido: Partido): JugadaCuota => ({ ...preparar(cuota, partido), cuota });

const orden = (pick: Pick) => (pick.tipo === "valor" ? 100 + (pick.ev ?? 0) : pick.confianza + pick.probFinal);
/** Lo que todavía no empieza va primero. */
export const mejoresPrimero = (picks: Pick[]) =>
  [...picks].sort((a, b) => Number(yaEmpezo(a.inicio)) - Number(yaEmpezo(b.inicio)) || orden(b) - orden(a));
