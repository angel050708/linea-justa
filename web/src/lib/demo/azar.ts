/** Generador con semilla: los datos de ejemplo salen iguales en cada arranque. */
export function crearAzar(semilla: number) {
  let estado = semilla >>> 0;
  const siguiente = () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    siguiente,
    entre: (minimo: number, maximo: number) => minimo + (maximo - minimo) * siguiente(),
    normal: () => Math.sqrt(-2 * Math.log(1 - siguiente())) * Math.cos(2 * Math.PI * siguiente()),
  };
}

export const redondear = (valor: number, cifras: number) => Number(valor.toFixed(cifras));

/** PMF de una binomial negativa con la media y la dispersión dadas. Suma 1. */
export function binomialNegativa(media: number, dispersion: number): number[] {
  const exito = dispersion / (dispersion + media);
  const pesos = [exito ** dispersion];
  let acumulada = pesos[0]!;
  for (let k = 1; acumulada < 0.99995 && k < 160; k += 1) {
    const peso = (pesos[k - 1]! * (k - 1 + dispersion) * (1 - exito)) / k;
    pesos.push(peso);
    acumulada += peso;
  }
  return pesos.map((peso) => redondear(peso / acumulada, 7));
}
