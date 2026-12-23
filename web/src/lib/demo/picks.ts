import type { Estadistica, LineaCuota, Parlay, PartidoDetalle, Pick, Resultado } from "../contrato";
import { cuotaJustaDe, describirMovimiento, nombreCasa } from "../cuotas";
import { cuotaJusta, cuotaMinima, repartir, valorEsperado, type Reparto } from "../probabilidad";
import { crearAzar, redondear } from "./azar";
import { sortear } from "./jugadores";
import { CASAS, lineasDePartido } from "./lineas";

const EV_VALOR = 0.03;
const VALOR_POR_PARTIDO = 3;

interface Liquidacion {
  resultado: Resultado;
  valorReal: number | null;
}
type Base = Omit<Pick, "id" | "resultado" | "valorReal" | "clv" | "confianza" | "partidoId" | "inicio" | "enfrentamiento">;

export function picksDePartido(partido: PartidoDetalle): Pick[] {
  if (!partido.proyeccion || !partido.mercado) return [];
  const valores = deValor(partido);
  const ocupados = new Set(valores.map((pick) => pick.jugador?.id));
  return [...valores, ...deReferencia(partido).filter((pick) => !ocupados.has(pick.jugador?.id)), ...arriesgadas(partido)].map((base, i) => {
    const { probFinal, ev } = base;
    return {
      ...base, id: partido.id * 100 + i, partidoId: partido.id, inicio: partido.inicio, enfrentamiento: `${partido.visita.abrev} @ ${partido.local.abrev}`,
      confianza: (ev ?? 0) > 0.06 || probFinal > 0.62 ? 3 : probFinal > 0.45 ? 2 : 1,
      ...liquidar(partido, base, i), clv: partido.estado === "final" && base.cuota !== null ? redondear(0.03 - 0.018 * (i % 4), 3) : null,
    };
  });
}

function deValor(partido: PartidoDetalle): Base[] {
  const mejores = lineasDePartido(partido).filter((una) => una.ev >= EV_VALOR).sort((a, b) => b.ev - a.ev);
  const porSujeto = new Map<number | null, LineaCuota>();
  for (const una of mejores) if (!porSujeto.has(una.jugador?.id ?? null)) porSujeto.set(una.jugador?.id ?? null, una);
  return [...porSujeto.values()].slice(0, VALOR_POR_PARTIDO).map(({ precios, movimiento, jugador, equipoId, mercado, lado, linea, probModelo, probMercado, probFinal, cuotaMinima: minima, ev, fraccionBanca }) => {
    const { casa, cuota } = precios[0]!;
    const justa = cuotaJustaDe({ cuota, ev, probFinal })!;
    return {
      jugador, equipoId, mercado, lado, linea, tipo: "valor", probModelo, probMercado, probFinal, cuota, casa, cuotaJusta: redondear(justa, 4), cuotaMinima: minima, ev, fraccionBanca,
      razones: [`${nombreCasa(casa, CASAS.map((una) => ({ ...una, lineas: 0 })))} paga ${cuota.toFixed(2)} y lo justo es ${justa.toFixed(2)}`, describirMovimiento(movimiento), "El modelo coincide con el mercado"].filter((razon) => razon !== null),
    };
  });
}

/** Una línea alta de puntos, que sale pocas veces y paga 3 o más. */
function arriesgadas(partido: PartidoDetalle): Base[] {
  const elegida = partido.proyecciones.filter((una) => una.estadistica === "pts" && una.minutos > 24 && una.probJugar > 0.8)[partido.id % 3];
  if (!elegida) return [];
  const linea = Math.floor(elegida.media * 1.3) + 0.5;
  const reparto = repartir({ minimo: 0, pmf: elegida.pmf }, linea, "mas");
  const cuota = redondear(cuotaJusta(reparto)! * 0.92, 2);
  const casa = CASAS[0]!.id;
  return [{
    jugador: elegida.jugador, equipoId: elegida.jugador.equipoId, mercado: "pts", lado: "mas", linea, tipo: "arriesgado",
    probModelo: redondear(reparto.gana, 4), probMercado: redondear(reparto.gana, 4), probFinal: redondear(reparto.gana, 4),
    cuota, casa, cuotaJusta: redondear(cuotaJusta(reparto)!, 4), cuotaMinima: redondear(cuotaMinima(reparto)!, 4),
    ev: redondear(valorEsperado(reparto, cuota), 4), fraccionBanca: null, razones: elegida.factores.slice(0, 3).map((factor) => factor.texto),
  }];
}

const MERCADOS_DE_EJEMPLO: Estadistica[] = ["pts", "reb", "ast", "pra", "fg3"];

function deReferencia(partido: PartidoDetalle): Base[] {
  return MERCADOS_DE_EJEMPLO.flatMap((estadistica, i): Base[] => {
    const candidatas = partido.proyecciones.filter((una) => una.estadistica === estadistica && una.minutos > 17 && una.probJugar > 0.8);
    const elegida = candidatas[(partido.id + i * 3) % candidatas.length];
    if (!elegida) return [];
    const lado = elegida.media >= elegida.promedioTemporada ? "mas" : "menos";
    const linea = Math.max(0.5, elegida.lineaReferencia + (lado === "mas" ? -1 : 1));
    const reparto = repartir({ minimo: 0, pmf: elegida.pmf }, linea, lado);
    return [{
      jugador: elegida.jugador, equipoId: elegida.jugador.equipoId, mercado: estadistica, lado, linea, tipo: "referencia",
      probModelo: redondear(reparto.gana, 4), probMercado: elegida.conMercado ? redondear(reparto.gana - 0.004, 4) : null, probFinal: redondear(reparto.gana, 4),
      cuota: null, casa: null, cuotaJusta: redondear(cuotaJusta(reparto)!, 4), cuotaMinima: redondear(cuotaMinima(reparto)!, 4), ev: null, fraccionBanca: null,
      razones: elegida.factores.slice(0, 3).map((factor) => factor.texto),
    }];
  });
}

function liquidar(partido: PartidoDetalle, { mercado, lado, linea, jugador }: Base, i: number): Liquidacion {
  if (partido.estado !== "final" || !partido.marcador) return { resultado: "pendiente", valorReal: null };
  const margen = partido.marcador.local - partido.marcador.visita;
  if (mercado === "handicap" || mercado === "ganador") {
    const diferencia = (lado === "local" ? margen : -margen) + (linea ?? 0);
    return { resultado: diferencia > 0 ? "gana" : diferencia < 0 ? "pierde" : "nula", valorReal: lado === "local" ? margen : -margen };
  }
  const proyeccion = partido.proyecciones.find((una) => una.jugador.id === jugador?.id && una.estadistica === mercado);
  const valorReal = proyeccion
    ? sortear(proyeccion.pmf, crearAzar(partido.id * 17 + i).siguiente())
    : partido.marcador.local + partido.marcador.visita;
  return { resultado: valorReal > (linea ?? 0) === (lado === "mas") ? "gana" : "pierde", valorReal };
}

const PERFILES: { perfil: Parlay["perfil"]; nombre: string; elegir: (picks: Pick[]) => Pick[] }[] = [
  { perfil: "conservador", nombre: "Dos probables", elegir: (picks) => porProbabilidad(distintos(picks)).slice(0, 2) },
  { perfil: "equilibrado", nombre: "Tres partidos, tres jugadas", elegir: (picks) => distintos(picks).slice(0, 3) },
  { perfil: "mismo_partido", nombre: "Todo en un partido", elegir: (picks) => picks.filter((pick) => pick.partidoId === picks[0]?.partidoId).slice(0, 3) },
  { perfil: "agresivo", nombre: "Cinco a la vez", elegir: (picks) => porProbabilidad(picks).slice(0, 5) },
];
const porProbabilidad = (picks: Pick[]) => [...picks].sort((a, b) => b.probFinal - a.probFinal);
const distintos = (picks: Pick[]) => [...new Map(porProbabilidad(picks).reverse().map((pick) => [pick.partidoId, pick])).values()];

const PAGOS = [2, 3, 5];

/** El primer grupo de picks con precio que llega al pago buscado sin pasarse mucho. */
function paraPagar(picks: Pick[], objetivo: number): Pick[] {
  const conPrecio = picks.filter((pick) => pick.cuota !== null);
  const buscar = (desde: number, elegidos: Pick[], cuota: number): Pick[] | null => {
    if (elegidos.length >= 2 && cuota >= objetivo * 0.95) return cuota <= objetivo * 1.4 ? elegidos : null;
    if (elegidos.length === 4) return null;
    for (let i = desde; i < conPrecio.length; i += 1) {
      const hallado = buscar(i + 1, [...elegidos, conPrecio[i]!], cuota * conPrecio[i]!.cuota!);
      if (hallado) return hallado;
    }
    return null;
  };
  return buscar(0, [], 1) ?? [];
}

export function parlaysDe(todos: Pick[]): Parlay[] {
  const picks = todos.filter((pick) => pick.tipo !== "arriesgado");
  const moldes = [
    ...PAGOS.map((objetivo) => ({ perfil: "por_cuota" as const, nombre: `Para que pague ${objetivo}`, cuotaObjetivo: objetivo, patas: paraPagar(picks, objetivo) })),
    ...PERFILES.map(({ perfil, nombre, elegir }) => ({ perfil, nombre, cuotaObjetivo: null, patas: elegir(picks) })),
  ];
  return moldes.flatMap(({ patas, ...molde }, i): Parlay[] => {
    if (patas.length < 2) return [];
    const cuentas = combinar(patas.map((pick) => pick.probFinal), patas.map((pick) => pick.partidoId));
    const cuota = patas.every((pick) => pick.cuota !== null) ? redondear(patas.reduce((producto, pick) => producto * pick.cuota!, 1), 2) : null;
    const reparto: Reparto = { gana: cuentas.probConjunta, nula: 0, pierde: 1 - cuentas.probConjunta };
    const resultados = patas.map((pick) => pick.resultado);
    const resultado = resultados.includes("pierde") ? "pierde" : resultados.includes("pendiente") ? "pendiente" : "gana";
    return [{ id: picks[0]!.id * 10 + i, ...molde, patas, ...cuentas, cuota, ev: cuota === null ? null : redondear(valorEsperado(reparto, cuota), 4), casa: null, resultado }];
  });
}

/** Junta probabilidades y sube un poco la conjunta por cada par del mismo partido. */
export function combinar(probabilidades: number[], partidos: number[]) {
  const probIndependiente = probabilidades.reduce((producto, p) => producto * p, 1);
  const pares = partidos.reduce((cuenta, partido, i) => cuenta + partidos.slice(i + 1).filter((otro) => otro === partido).length, 0);
  const probConjunta = Math.min(Math.min(...probabilidades), probIndependiente * (1 + 0.07 * pares));
  const reparto: Reparto = { gana: probConjunta, nula: 0, pierde: 1 - probConjunta };
  return {
    probConjunta: redondear(probConjunta, 5), probIndependiente: redondear(probIndependiente, 5),
    cuotaJusta: redondear(cuotaJusta(reparto)!, 3), cuotaMinima: redondear(cuotaMinima(reparto, 0.05)!, 3),
  };
}
