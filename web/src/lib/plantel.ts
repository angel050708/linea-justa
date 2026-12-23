import type { EstadoJugador, JugadorBreve, Lesion, Proyeccion } from "./contrato";

export interface JugadorPartido {
  jugador: JugadorBreve;
  minutos: number;
  estado: EstadoJugador;
  /** Si el cálculo publicado ya cuenta con él. */
  juega: boolean;
}

/** Junta a los proyectados con los que están fuera, ordenados por minutos. */
export function jugadoresDelPartido(proyecciones: Proyeccion[], lesiones: Lesion[]): JugadorPartido[] {
  const jugadores = new Map<number, JugadorPartido>();
  for (const { jugador, minutos, estadoJugador, probJugar } of proyecciones) {
    if (!jugadores.has(jugador.id)) jugadores.set(jugador.id, { jugador, minutos, estado: estadoJugador, juega: probJugar > 0 && estadoJugador !== "fuera" });
  }
  for (const { jugador, estado, minutosPromedio } of lesiones) {
    if (!jugadores.has(jugador.id)) jugadores.set(jugador.id, { jugador, minutos: minutosPromedio ?? 0, estado, juega: false });
  }
  return [...jugadores.values()].sort((a, b) => b.minutos - a.minutos);
}
