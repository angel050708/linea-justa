import { z } from "zod";
import type { Casa, LineaCuota, Mercado } from "./contrato";
import { MERCADOS, NOMBRE_ESTADISTICA, esEstadistica } from "./etiquetas";
import { conSigno, cuota as textoCuota, cuotaMinimaTexto, decimal, linea as textoLinea, lineaConSigno } from "./formato";

/** EV desde el que el motor llama "valor" a una jugada. */
export const EV_VALOR = 0.03;
const TOLERANCIA_JUSTA = 0.005;
export const POR_PAGINA = 40;

export type Veredicto = "vale" | "sin_mercado" | "justa" | "poco";
export const VEREDICTOS: Record<Veredicto, { nombre: string }> = {
  vale: { nombre: "Vale la pena" },
  sin_mercado: { nombre: "Sin comparar" },
  justa: { nombre: "Justa" },
  poco: { nombre: "Pagan poco" },
};

/** Sin precio de mercado no hay con qué decir que pagan de más: el modelo solo pierde contra el mercado. */
export function juzgarCuota({ cuota, cuotaMinima, ev, probMercado }: { cuota: number; cuotaMinima: number; ev: number; probMercado: number | null }): Veredicto {
  if (cuota + 1e-9 >= cuotaMinima) return probMercado === null ? "sin_mercado" : "vale";
  return ev >= -TOLERANCIA_JUSTA ? "justa" : "poco";
}

/** El precio al que la jugada queda en cero. Sale del EV publicado, así también cuadra cuando hay devoluciones. */
export const cuotaJustaDe = ({ cuota, ev, probFinal }: { cuota: number; ev: number; probFinal: number }) => (probFinal > 0 ? cuota - ev / probFinal : null);

export function describirMovimiento(movimiento: number | null): string | null {
  if (movimiento === null) return null;
  const puntos = Math.round(Math.abs(movimiento) * 100);
  if (puntos < 1) return "El precio casi no se ha movido";
  return movimiento > 0 ? `El dinero se movió hacia aquí (+${puntos} de cada 100)` : `El dinero se fue al otro lado (−${puntos} de cada 100)`;
}

const CASAS_CONOCIDAS: Record<string, string> = {
  kalshi: "Kalshi", polymarket: "Polymarket", draftkings: "DraftKings", fanduel: "FanDuel", betmgm: "BetMGM", williamhill_us: "Caesars", bet365: "bet365",
  pinnacle: "Pinnacle", bovada: "Bovada", betonlineag: "BetOnline", espnbet: "ESPN BET", fanatics: "Fanatics", betrivers: "BetRivers",
};
export function nombreCasa(id: string, casas: Casa[] = []): string {
  return casas.find((casa) => casa.id === id)?.nombre ?? CASAS_CONOCIDAS[id] ?? id.replaceAll("_", " ").replace(/(?<=^|\s)\p{L}/gu, (letra) => letra.toUpperCase());
}

/** Renglones reales del día, escritos como los copiaría alguien de su casa. */
export function textoDeEjemplo(lineas: LineaCuota[]): string {
  const jugadores = new Set<number>();
  const renglones = lineas.flatMap((una) => {
    const mejor = una.precios[0];
    if (!mejor || !una.jugador || !esEstadistica(una.mercado) || una.linea === null || jugadores.has(una.jugador.id)) return [];
    // Una casa local suele pagar algo menos que las bolsas: así el ejemplo trae de todo.
    const pago = mejor.cuota * (jugadores.size % 2 ? 0.94 : 1);
    jugadores.add(una.jugador.id);
    const lado = una.lado === "menos" ? "menos" : "más";
    return [`${una.jugador.nombre} ${lado} de ${textoLinea(una.linea)} ${NOMBRE_ESTADISTICA[una.mercado]} ${decimal(Math.max(1.05, pago), 2)}`];
  });
  return renglones.slice(0, 5).join("\n");
}

export const RANGOS = [
  { clave: "1.5-2", nombre: "1.50 a 2", minima: "1.5", maxima: "2" },
  { clave: "2-3", nombre: "2 a 3", minima: "2", maxima: "3" },
  { clave: "3-5", nombre: "3 a 5", minima: "3", maxima: "5" },
  { clave: "5", nombre: "5 o más", minima: "5", maxima: undefined },
] as const;
export const VENTAJAS = [
  { clave: "3", nombre: "3 o más", minima: "0.03" },
  { clave: "5", nombre: "5 o más", minima: "0.05" },
  { clave: "10", nombre: "10 o más", minima: "0.1" },
  { clave: "todo", nombre: "Todas", minima: undefined },
] as const;
const VENTAJA_NORMAL = "3";

const uno = (valor: unknown) => (Array.isArray(valor) ? valor[0] : valor);
const opcional = <E extends z.ZodType>(esquema: E) => z.preprocess(uno, esquema.optional()).catch(undefined);
const esquemaFiltros = z.object({
  fecha: opcional(z.iso.date()),
  cuota: opcional(z.enum(RANGOS.map((rango) => rango.clave))),
  mercado: opcional(z.enum(MERCADOS)),
  partido: opcional(z.string().regex(/^\d{1,10}$/)),
  casa: opcional(z.string().regex(/^[a-z0-9_-]{1,40}$/i)),
  ventaja: z.preprocess(uno, z.enum(VENTAJAS.map((ventaja) => ventaja.clave))).catch(VENTAJA_NORMAL),
  pagina: z.preprocess(uno, z.coerce.number().int().min(1).max(50)).catch(1),
});
export type FiltrosCuotas = z.output<typeof esquemaFiltros>;

/** Lo que no se entienda de la dirección se ignora: un enlace viejo nunca debe romper la página. */
export const leerFiltros = (parametros: Record<string, string | string[] | undefined>): FiltrosCuotas => esquemaFiltros.parse(parametros);

export function parametrosDeCuotas({ fecha, cuota, mercado, partido, casa, ventaja, pagina }: FiltrosCuotas): Record<string, string | undefined> {
  const rango = RANGOS.find((candidato) => candidato.clave === cuota);
  return {
    fecha, mercado, casa, partidoId: partido, cuotaMin: rango?.minima, cuotaMax: rango?.maxima,
    evMin: VENTAJAS.find((candidata) => candidata.clave === ventaja)?.minima,
    orden: "ev", limite: String(POR_PAGINA), desde: pagina > 1 ? String((pagina - 1) * POR_PAGINA) : undefined,
  };
}

/** Dirección de la página con un cambio aplicado. Cambiar un filtro vuelve a la primera página. */
export function direccionCuotas(filtros: FiltrosCuotas, cambio: Partial<Record<keyof FiltrosCuotas, string | number | undefined>>): string {
  const { ventaja, pagina, ...resto } = { ...filtros, pagina: 1, ...cambio };
  const consulta = new URLSearchParams();
  for (const [clave, valor] of Object.entries(resto)) if (valor) consulta.set(clave, String(valor));
  if (ventaja && ventaja !== VENTAJA_NORMAL) consulta.set("ventaja", String(ventaja));
  if (Number(pagina) > 1) consulta.set("pagina", String(pagina));
  return `/cuotas${consulta.size ? `?${consulta}` : ""}`;
}

/** Texto corto de una línea dentro de una tabla de un solo jugador o partido. */
export function lineaCorta({ mercado, lado, linea }: { mercado: Mercado; lado: LineaCuota["lado"]; linea: number | null }, rivales: { local: string; visita: string }): string {
  if (lado === "local" || lado === "visita") return linea === null ? `Gana ${rivales[lado]}` : `${rivales[lado]} ${lineaConSigno(linea)}`;
  return `${lado === "mas" ? "Más" : "Menos"} de ${textoLinea(linea ?? 0)}${mercado === "total" ? " en total" : ""}`;
}


/** Un parlay pide margen sobre lo justo: los errores de cada jugada se multiplican. */
export function juzgarParlay({ paga, justa, minima, ev }: { paga: number; justa: number; minima: number; ev: number | null }): { vale: boolean; titulo: string; detalle: string } {
  const aLaLarga = ev === null ? "" : ` A la larga, ${conSigno(ev * 100)} por cada 100.`;
  if (paga >= minima) return { vale: true, titulo: "Vale la pena.", detalle: `Lo justo es ${textoCuota(justa)}.${aLaLarga}` };
  if (paga > justa) return { vale: false, titulo: "Casi, pero no alcanza.", detalle: `Paga algo más de lo justo (${textoCuota(justa)}). En un parlay el error se acumula: pide ${cuotaMinimaTexto(minima)} o más.` };
  return { vale: false, titulo: "No vale la pena.", detalle: `Lo justo es ${textoCuota(justa)}: pide ${cuotaMinimaTexto(minima)} o más.${aLaLarga}` };
}
