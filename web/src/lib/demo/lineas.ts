import type { Casa, Estadistica, Lado, LineaCuota, Mercado, PartidoDetalle, PrecioCasa } from "../contrato";
import { distribucionDePata, type Pata } from "../jugadas";
import { cuotaMinima, fraccionBanca, repartir, valorEsperado, type Reparto } from "../probabilidad";
import { crearAzar, redondear } from "./azar";
import { hoyEste } from "./fecha";

export const CASAS: (Omit<Casa, "lineas"> & { margen: number })[] = [
  { id: "kalshi", nombre: "Kalshi", tipo: "bolsa", margen: 0.018 },
  { id: "polymarket", nombre: "Polymarket", tipo: "bolsa", margen: 0.022 },
  { id: "casa_norte", nombre: "Casa Norte", tipo: "casa", margen: 0.045 },
  { id: "casa_sur", nombre: "Casa Sur", tipo: "casa", margen: 0.055 },
];
const CON_PRECIO: Estadistica[] = ["pts", "reb", "ast", "fg3", "pra"];

export const capturaDemo = () => `${hoyEste()}T22:30:00Z`;

export function evaluar(partido: PartidoDetalle, pata: Pata): Reparto | null {
  const corte = distribucionDePata(pata, partido);
  return corte && repartir(corte.distribucion, corte.umbral, corte.sentido);
}

function armarLinea(partido: PartidoDetalle, pata: Pata, semilla: number): LineaCuota | null {
  const reparto = evaluar(partido, pata);
  if (!reparto || reparto.gana < 0.06 || reparto.gana > 0.92) return null;
  const azar = crearAzar(semilla);
  const jugador = partido.proyecciones.find((una) => una.jugador.id === pata.jugadorId)?.jugador ?? null;
  const justa = 1 + reparto.pierde / reparto.gana;
  const precios = CASAS.filter(() => azar.siguiente() < 0.78)
    .map(({ id, tipo, margen }): PrecioCasa => {
      const cuota = redondear(1 + (justa - 1) * (1 - margen * 1.6 + azar.normal() * 0.035), 2);
      return {
        casa: id, cuota: Math.max(1.02, cuota), apertura: azar.siguiente() < 0.85 ? redondear(Math.max(1.02, cuota * azar.entre(0.94, 1.06)), 2) : null,
        disponible: tipo === "bolsa" ? Math.round(azar.entre(40, 2_400)) : null, actualizada: capturaDemo(),
      };
    })
    .sort((a, b) => b.cuota - a.cuota);
  const mejor = precios[0];
  if (!mejor) return null;
  const equipoId = pata.lado === "local" ? partido.local.id : pata.lado === "visita" ? partido.visita.id : null;
  return {
    partidoId: partido.id, inicio: partido.inicio, enfrentamiento: `${partido.visita.abrev} @ ${partido.local.abrev}`, jugador, equipoId: jugador?.equipoId ?? equipoId,
    mercado: pata.mercado, lado: pata.lado, linea: pata.linea, precios,
    probModelo: redondear(Math.min(0.97, Math.max(0.03, reparto.gana + azar.normal() * 0.035)), 4), probMercado: redondear(reparto.gana - 0.004, 4), probFinal: redondear(reparto.gana, 4),
    cuotaMinima: redondear(cuotaMinima(reparto)!, 4), ev: redondear(valorEsperado(reparto, mejor.cuota), 4), fraccionBanca: redondear(fraccionBanca(reparto, mejor.cuota), 4),
    movimiento: azar.siguiente() < 0.85 ? redondear(azar.normal() * 0.022, 3) : null,
  };
}

function patasConPrecio(partido: PartidoDetalle): Pata[] {
  const { id: partidoId, mercado, proyecciones } = partido;
  if (!mercado) return [];
  const deJugadores = proyecciones
    .filter((una) => una.conMercado && CON_PRECIO.includes(una.estadistica))
    .flatMap((una) => {
      const paso = una.media > 15 ? 5 : una.media > 5 ? 2 : 1;
      return [-1, 0, 1].map((k) => una.lineaReferencia + k * paso).filter((linea) => linea > 0)
        .flatMap((linea) => (["mas", "menos"] as const).map((lado) => ({ partidoId, jugadorId: una.jugador.id, mercado: una.estadistica, lado, linea })));
    });
  const deEquipo: [Mercado, Lado, number | null][] = [["ganador", "local", null], ["ganador", "visita", null]];
  if (mercado.handicapLocal !== null) deEquipo.push(["handicap", "local", mercado.handicapLocal], ["handicap", "visita", -mercado.handicapLocal]);
  if (mercado.total !== null) deEquipo.push(["total", "mas", mercado.total], ["total", "menos", mercado.total]);
  return [...deEquipo.map(([cual, lado, linea]) => ({ partidoId, jugadorId: null, mercado: cual, lado, linea })), ...deJugadores];
}

export const lineasDePartido = (partido: PartidoDetalle): LineaCuota[] =>
  patasConPrecio(partido).flatMap((pata, i) => armarLinea(partido, pata, partido.id * 1_000 + i) ?? []);
