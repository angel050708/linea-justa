import { cuantil, type Distribucion } from "./probabilidad";

export interface Columnas {
  desde: number;
  hasta: number;
  /** alto: de 0 a 100, contra el valor más probable. */
  barras: { valor: number; alto: number }[];
}

const COLA = 0.005;

/** Una columna por resultado posible. Se recortan las colas que casi nunca pasan, sin dejar la línea por fuera. */
export function columnas(distribucion: Distribucion, linea: number): Columnas {
  const primero = Math.max(distribucion.minimo, Math.min(cuantil(distribucion, COLA), Math.floor(linea)));
  const ultimo = Math.max(cuantil(distribucion, 1 - COLA), Math.ceil(linea), primero + 4);
  const valores = Array.from({ length: ultimo - primero + 1 }, (_, i) => ({ valor: primero + i, prob: distribucion.pmf[primero + i - distribucion.minimo] ?? 0 }));
  const mayor = Math.max(...valores.map(({ prob }) => prob)) || 1;
  return { desde: primero - 0.5, hasta: ultimo + 0.5, barras: valores.map(({ valor, prob }) => ({ valor, alto: (prob / mayor) * 100 })) };
}
