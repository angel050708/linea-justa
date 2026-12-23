const REGION = "es-HN";
const HORA_LOCAL = "America/Tegucigalpa";
const ESPACIO = "\u00a0";

export const decimal = (valor: number, cifras = 1) =>
  valor.toLocaleString("en-US", { minimumFractionDigits: cifras, maximumFractionDigits: cifras });
export const entero = (valor: number) => decimal(valor, 0);
export const cuota = (valor: number) => decimal(valor, valor >= 100 ? 0 : 2);
/** La cuota mínima se redondea hacia arriba: hacia abajo prometería un precio que no alcanza. Se perdona medio milésimo de redondeo. */
export const cuotaMinimaTexto = (valor: number) => cuota(Math.ceil(valor * 100 - 0.05) / 100);
export const porcentaje = (fraccion: number, cifras = 0) => `${decimal(fraccion * 100, cifras)}${ESPACIO}%`;

export function conSigno(valor: number, cifras = 1) {
  const redondo = Number(valor.toFixed(cifras));
  if (redondo === 0) return decimal(0, cifras);
  return `${redondo > 0 ? "+" : "−"}${decimal(Math.abs(redondo), cifras)}`;
}
export const cambio = (indice: number, cifras = 0) => `${conSigno((indice - 1) * 100, cifras)}${ESPACIO}%`;
/** Las líneas enteras o de medio punto se escriben tal cual: 24, 24.5. */
export const linea = (valor: number) => decimal(valor, Number.isInteger(valor) ? 0 : 1);
export const lineaConSigno = (valor: number) => (valor === 0 ? "0" : `${valor > 0 ? "+" : "−"}${linea(Math.abs(valor))}`);

const formatoHora = new Intl.DateTimeFormat(REGION, { hour: "numeric", minute: "2-digit", hour12: true, timeZone: HORA_LOCAL });
const formatoInstante = new Intl.DateTimeFormat(REGION, {
  weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: HORA_LOCAL,
});
/** Las fechas del contrato son días, no instantes: se leen en UTC para que no se corran. */
const deDia = (fecha: string) => new Date(`${fecha}T12:00:00Z`);
const formatear = (opciones: Intl.DateTimeFormatOptions) => {
  const formato = new Intl.DateTimeFormat(REGION, { ...opciones, timeZone: "UTC" });
  return (fecha: string) => formato.format(deDia(fecha)).replace(",", "").replaceAll(".", "");
};

export const hora = (instante: string) => formatoHora.format(new Date(instante));
export const fechaHora = (instante: string) => formatoInstante.format(new Date(instante));
export const diaLargo = formatear({ weekday: "long", day: "numeric", month: "long" });
export const diaCorto = formatear({ weekday: "short", day: "numeric" });
export const diaMes = formatear({ day: "numeric", month: "short" });

export const plural = (cantidad: number, uno: string, varios: string) => `${entero(cantidad)} ${cantidad === 1 ? uno : varios}`;
/** "1 de cada 6". Con más de la mitad se lee mejor sobre 100. */
export function unaDeCada(probabilidad: number): string {
  if (probabilidad <= 0) return "nunca";
  if (probabilidad > 0.4) return `${Math.round(probabilidad * 100)} de cada 100`;
  return `1 de cada ${entero(Math.round(1 / probabilidad))}`;
}
export const mayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
