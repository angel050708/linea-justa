import "server-only";
import type { LineaCuota, PartidoDetalle, Pick } from "./contrato";
import { intentar, obtenerPartido } from "./datos";
import { esquemaFecha } from "./esquemas";
import { prepararCuota, prepararPick, type JugadaCuota, type JugadaPick } from "./jugadas";

export type Parametros = Promise<Record<string, string | string[] | undefined>>;

export async function leerFecha(parametros: Parametros): Promise<string | undefined> {
  const resultado = esquemaFecha.safeParse((await parametros).fecha);
  return resultado.success ? resultado.data : undefined;
}

async function partidosDe(jugadas: { partidoId: number }[]): Promise<Map<number, PartidoDetalle>> {
  const ids = [...new Set(jugadas.map((una) => una.partidoId))];
  const intentos = await Promise.all(ids.map((id) => intentar(obtenerPartido(id))));
  return new Map(intentos.flatMap((intento, i) => (intento.ok ? [[ids[i]!, intento.datos] as const] : [])));
}

/** Une cada jugada con la distribución de su partido. Si un partido falla, sus jugadas salen sin gráfica. */
export async function prepararPicks(picks: Pick[]): Promise<JugadaPick[]> {
  const partidos = await partidosDe(picks);
  return picks.map((pick) => prepararPick(pick, partidos.get(pick.partidoId)));
}
export async function prepararCuotas(cuotas: LineaCuota[]): Promise<JugadaCuota[]> {
  const partidos = await partidosDe(cuotas);
  return cuotas.map((cuota) => prepararCuota(cuota, partidos.get(cuota.partidoId)));
}
