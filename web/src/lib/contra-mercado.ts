import type { ContraMercado } from "./contrato";

type Resultado = ContraMercado["estrategia"][number];
type Fila = ContraMercado["porMercado"][number];

/** Un 95 % de confianza: 1.96 errores estándar a cada lado. */
export const margenDeError = ({ error }: Resultado) => 1.96 * error;

export type Lectura = "perdida" | "ganancia" | "suerte";
/** Solo se llama ganancia o pérdida a lo que no cabe explicar por suerte. */
export function leerEstrategia(resultado: Resultado): Lectura {
  const margen = margenDeError(resultado);
  if (resultado.apuestas === 0 || Math.abs(resultado.roi) <= margen) return "suerte";
  return resultado.roi > 0 ? "ganancia" : "perdida";
}

const EMPATE = 0.0005;
export function masExacto({ logLossModelo, logLossMercado }: Fila): "modelo" | "mercado" | "parejo" {
  if (Math.abs(logLossModelo - logLossMercado) < EMPATE) return "parejo";
  return logLossModelo < logLossMercado ? "modelo" : "mercado";
}
