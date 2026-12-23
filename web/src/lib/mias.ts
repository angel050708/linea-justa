import type { Estadistica, JugadaSeguida, JugadorVivo, PartidoVivoDetalle, Resultado } from "./contrato";
import { esEstadistica } from "./etiquetas";
import { entero, linea as textoLinea } from "./formato";
import type { Pata } from "./jugadas";
import { enJuego } from "./vivo";

type Contada = "pts" | "reb" | "ast" | "fg3" | "stl" | "blk" | "tov";
const PARTES: Record<Estadistica, Contada[]> = {
  pts: ["pts"], reb: ["reb"], ast: ["ast"], fg3: ["fg3"], stl: ["stl"], blk: ["blk"], tov: ["tov"],
  pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"],
};
const sumar = (jugador: JugadorVivo, estadistica: Estadistica) => PARTES[estadistica].reduce((suma, clave) => suma + jugador[clave], 0);

export interface Avance {
  /** Lo que lleva, o la diferencia del equipo elegido. */
  actual: string;
  texto: string;
  resultado: Resultado;
  /** Para dibujarlo, de 0 a 100. */
  lleno: number;
  linea: number;
  menos: boolean;
}

const HOLGURA = 1.25;
const POR_PUNTO = 2.5;

type Jugada = globalThis.Pick<Pata, "mercado" | "lado" | "linea">;

/** Lo que lleva: la estadística, la diferencia del lado elegido o los puntos entre los dos. Null si no se sabe todavía. */
function actualDe(pata: Pata, partido: PartidoVivoDetalle): number | null {
  const { marcador } = partido;
  if (!marcador || !(partido.estado === "final" || enJuego(partido))) return null;
  if (pata.mercado === "total") return marcador.local + marcador.visita;
  if (!esEstadistica(pata.mercado)) return pata.lado === "visita" ? marcador.visita - marcador.local : marcador.local - marcador.visita;
  // Sin estadísticas del partido no se sabe si jugó: callar es mejor que decir que no.
  if (!partido.jugadores.length) return null;
  const jugador = partido.jugadores.find((uno) => uno.jugador.id === pata.jugadorId);
  return jugador ? sumar(jugador, pata.mercado) : 0;
}

/** Cómo va una jugada sabiendo cuánto lleva. */
export function avanceCon({ mercado, lado, linea }: Jugada, actual: number, final: boolean): Avance {
  if (mercado === "ganador" || mercado === "handicap") return deEquipo(actual, mercado === "ganador" ? 0 : linea ?? 0, final);
  return contada(actual, { lado, linea }, final);
}
avanceCon.actual = actualDe;

/** Cómo va una jugada con lo que ha pasado hasta ahora. Null si el partido no empieza o no se reconoce. */
export function avanceDe(pata: Pata, partido: PartidoVivoDetalle): Avance | null {
  const actual = actualDe(pata, partido);
  if (actual === null) return null;
  const final = partido.estado === "final";
  if (final && esEstadistica(pata.mercado) && !partido.jugadores.find((uno) => uno.jugador.id === pata.jugadorId)?.min) return noJugo(pata);
  return avanceCon(pata, actual, final);
}

const noJugo = (jugada: Jugada): Avance => ({ ...avanceCon(jugada, 0, false), actual: "–", texto: "No jugó", resultado: "nula" });

/** Lo mismo para una jugada guardada en la cuenta: el resultado lo decide la API. */
export function avanceDeSeguida(jugada: JugadaSeguida): Avance | null {
  if (jugada.resultado === "nula" && jugada.actual === null) return noJugo(jugada);
  if (jugada.actual === null) return null;
  const avance = avanceCon(jugada, jugada.actual, jugada.estado === "final");
  return jugada.resultado === "pendiente" ? avance : { ...avance, resultado: jugada.resultado };
}

function contada(actual: number, { lado, linea: pedida }: Omit<Jugada, "mercado">, final: boolean): Avance {
  const linea = pedida ?? 0;
  const menos = lado === "menos";
  const tope = Math.max(linea * HOLGURA, actual, 1);
  const base = { actual: entero(actual), lleno: (actual / tope) * 100, linea: (linea / tope) * 100, menos };
  if (actual > linea) return { ...base, resultado: menos ? "pierde" : "gana", texto: menos ? "Se pasó" : "Ya salió" };
  if (final) return actual === linea ? { ...base, resultado: "nula", texto: "Se devuelve" } : { ...base, resultado: menos ? "gana" : "pierde", texto: menos ? "Salió" : "No salió" };
  if (menos) {
    const puede = Math.ceil(linea) - 1 - actual;
    return { ...base, resultado: "pendiente", texto: puede > 0 ? `Puede hacer ${puede} más` : "Una más y se pasa" };
  }
  const falta = Math.floor(linea) + 1 - actual;
  return { ...base, resultado: "pendiente", texto: `Le ${falta === 1 ? "falta" : "faltan"} ${falta}` };
}

function deEquipo(margen: number, ventaja: number, final: boolean): Avance {
  const saldo = margen + ventaja;
  const base = { actual: `${margen > 0 ? "+" : margen < 0 ? "−" : ""}${Math.abs(margen)}`, lleno: Math.max(2, Math.min(98, 50 + saldo * POR_PUNTO)), linea: 50, menos: false };
  if (final) return saldo === 0 ? { ...base, resultado: "nula", texto: "Se devuelve" } : { ...base, resultado: saldo > 0 ? "gana" : "pierde", texto: saldo > 0 ? "Salió" : "No salió" };
  if (ventaja === 0) return { ...base, resultado: "pendiente", texto: margen === 0 ? "Van empatados" : `Va ${margen > 0 ? "arriba" : "abajo"} por ${Math.abs(margen)}` };
  return { ...base, resultado: "pendiente", texto: saldo === 0 ? "Justo en la línea" : `Le ${saldo > 0 ? "sobran" : "faltan"} ${textoLinea(Math.abs(saldo))}` };
}
