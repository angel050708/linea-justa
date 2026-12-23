import type { Estadistica, EstadoJugador, Factor, Mercado, MercadoPartido, Parlay, Pick, Posicion } from "./contrato";

export const ESTADISTICAS = ["pts", "reb", "ast", "fg3", "stl", "blk", "tov", "pra", "pr", "pa", "ra"] as const satisfies readonly Estadistica[];
const DE_PARTIDO = ["ganador", "handicap", "total"] as const satisfies readonly MercadoPartido[];
export const MERCADOS = [...ESTADISTICAS, ...DE_PARTIDO] as const satisfies readonly Mercado[];

export const esEstadistica = (valor: unknown): valor is Estadistica => (ESTADISTICAS as readonly unknown[]).includes(valor);

/** Como se lee dentro de una frase: "Más de 24.5 puntos". */
export const NOMBRE_ESTADISTICA: Record<Estadistica, string> = {
  pts: "puntos",
  reb: "rebotes",
  ast: "asistencias",
  fg3: "triples",
  stl: "robos",
  blk: "tapones",
  tov: "pérdidas",
  pra: "puntos + rebotes + asistencias",
  pr: "puntos + rebotes",
  pa: "puntos + asistencias",
  ra: "rebotes + asistencias",
};

export const CORTO_ESTADISTICA: Record<Estadistica, string> = {
  pts: "Puntos", reb: "Rebotes", ast: "Asistencias", fg3: "Triples", stl: "Robos", blk: "Tapones", tov: "Pérdidas",
  pra: "Pts+Reb+Ast", pr: "Pts+Reb", pa: "Pts+Ast", ra: "Reb+Ast",
};

export const NOMBRE_MERCADO: Record<Mercado, string> = {
  ...CORTO_ESTADISTICA,
  ganador: "Ganador",
  handicap: "Hándicap",
  total: "Total del partido",
};

export const NOMBRE_POSICION: Record<Posicion | "todas", string> = { todas: "Todas", G: "Bases y escoltas", F: "Aleros", C: "Pívots" };
export const NOMBRE_ESTADO: Record<EstadoJugador, string> = {
  disponible: "Disponible", probable: "Probable", dudoso: "En duda", improbable: "Improbable", fuera: "Fuera",
};
/** Cuánto se llena el balón de estado: de seguro que juega a seguro que no. */
export const LLENADO_ESTADO: Record<EstadoJugador, number> = { disponible: 1, probable: 0.75, dudoso: 0.5, improbable: 0.25, fuera: 0 };

export const NOMBRE_CONFIANZA: Record<Pick["confianza"], string> = { 1: "Confianza baja", 2: "Confianza media", 3: "Confianza alta" };
export const NOMBRE_RESULTADO: Record<Pick["resultado"], string> = { pendiente: "Pendiente", gana: "Ganó", pierde: "Perdió", nula: "Se devolvió" };
export const NOMBRE_FACTOR: Record<Factor["clave"], string> = {
  forma: "Forma", minutos: "Minutos", rival: "Rival", ritmo: "Ritmo", bajas: "Bajas", historial: "Historial", contexto: "Contexto",
};
export const PERFIL_PARLAY: Record<Parlay["perfil"], { nombre: string; idea: string }> = {
  conservador: { nombre: "Conservador", idea: "Pocas jugadas y probables." },
  equilibrado: { nombre: "Equilibrado", idea: "Paga más y falla más." },
  agresivo: { nombre: "Agresivo", idea: "Casi siempre se pierde. Solo con dinero que no te haga falta." },
  por_cuota: { nombre: "Según lo que paga", idea: "Armado para llegar a ese pago." },
  mismo_partido: { nombre: "Mismo partido", idea: "Jugadas que se ayudan entre sí." },
};
