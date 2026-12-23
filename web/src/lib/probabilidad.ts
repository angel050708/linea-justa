/** P(valor = minimo + k) = pmf[k]. El mínimo permite usar lo mismo para puntos y para márgenes negativos. */
export interface Distribucion {
  minimo: number;
  pmf: readonly number[];
}
export type Sentido = "mas" | "menos";
export interface Reparto {
  gana: number;
  nula: number;
  pierde: number;
}

/** Ganancia esperada mínima para recomendar un precio cuando la jugada no trae la suya. */
export const EV_MINIMO = 0.03;
const FRACCION_KELLY = 0.25;
const TOPE_BANCA = 0.02;

export function repartir({ minimo, pmf }: Distribucion, linea: number, sentido: Sentido): Reparto {
  let encima = 0;
  let igual = 0;
  let debajo = 0;
  pmf.forEach((probabilidad, indice) => {
    const valor = minimo + indice;
    if (valor > linea) encima += probabilidad;
    else if (valor === linea) igual += probabilidad;
    else debajo += probabilidad;
  });
  return sentido === "mas" ? { gana: encima, nula: igual, pierde: debajo } : { gana: debajo, nula: igual, pierde: encima };
}

export const valorEsperado = ({ gana, pierde }: Reparto, cuota: number) => gana * (cuota - 1) - pierde;

/** Precio decimal al que se alcanza un valor esperado dado. Null si la jugada nunca gana. */
export const cuotaPara = ({ gana, pierde }: Reparto, valorBuscado: number) => (gana > 0 ? 1 + (pierde + valorBuscado) / gana : null);
export const cuotaJusta = (reparto: Reparto) => cuotaPara(reparto, 0);
export const cuotaMinima = (reparto: Reparto, evMinimo = EV_MINIMO) => cuotaPara(reparto, evMinimo);

/** Un cuarto de Kelly, con tope de 2 % de la banca. */
export function fraccionBanca(reparto: Reparto, cuota: number): number {
  const activa = reparto.gana + reparto.pierde;
  if (cuota <= 1 || activa <= 0) return 0;
  const completa = valorEsperado(reparto, cuota) / ((cuota - 1) * activa);
  return Math.min(TOPE_BANCA, Math.max(0, completa * FRACCION_KELLY));
}

/** Acepta decimal con punto o coma (1.92) y americana (+120, -110). */
export function leerCuota(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".").replace("−", "-");
  if (!/^[+-]?\d+(\.\d+)?$/.test(limpio)) return null;
  const numero = Number(limpio);
  if (/^[+-]/.test(limpio)) {
    if (Math.abs(numero) < 100) return null;
    return numero > 0 ? 1 + numero / 100 : 1 + 100 / -numero;
  }
  return numero > 1 && numero <= 100_000 ? numero : null;
}

/**
 * Inclina la distribución lo mínimo necesario para que la jugada gane con la probabilidad publicada.
 * La probabilidad final de un pick mezcla modelo y mercado; la pmf es solo del modelo.
 */
export function inclinar(distribucion: Distribucion, linea: number, sentido: Sentido, objetivo: number): Distribucion {
  if (Math.abs(repartir(distribucion, linea, sentido).gana - objetivo) < 0.00005) return distribucion;
  const con = (fuerza: number): Distribucion => {
    const pesos = distribucion.pmf.map((p, k) => p * Math.exp(fuerza * (distribucion.minimo + k - linea)));
    const suma = pesos.reduce((total, peso) => total + peso, 0);
    return { minimo: distribucion.minimo, pmf: pesos.map((peso) => peso / suma) };
  };
  let bajo = -2;
  let alto = 2;
  for (let vuelta = 0; vuelta < 50; vuelta += 1) {
    const medio = (bajo + alto) / 2;
    const falta = repartir(con(medio), linea, sentido).gana < objetivo;
    if (falta === (sentido === "mas")) bajo = medio;
    else alto = medio;
  }
  const resultado = con((bajo + alto) / 2);
  return Math.abs(repartir(resultado, linea, sentido).gana - objetivo) < 0.01 ? resultado : distribucion;
}

/** Aproxima un margen o un total por una normal en pasos de un punto. Un partido no termina empatado. */
export function normalDiscreta(media: number, sigma: number, { minimo, sinCero }: { minimo?: number; sinCero: boolean }): Distribucion {
  const desde = Math.max(minimo ?? -Infinity, Math.floor(media - 4 * sigma));
  const hasta = Math.ceil(media + 4 * sigma);
  const pesos = Array.from({ length: hasta - desde + 1 }, (_, k) => {
    const valor = desde + k;
    return sinCero && valor === 0 ? 0 : Math.exp(-0.5 * ((valor - media) / sigma) ** 2);
  });
  const suma = pesos.reduce((total, peso) => total + peso, 0);
  return { minimo: desde, pmf: pesos.map((peso) => peso / suma) };
}

export function cuantil({ minimo, pmf }: Distribucion, nivel: number): number {
  let acumulada = 0;
  for (const [k, probabilidad] of pmf.entries()) {
    acumulada += probabilidad;
    if (acumulada >= nivel) return minimo + k;
  }
  return minimo + pmf.length - 1;
}
