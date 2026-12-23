const canal = (valor: number) => (valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4);

function luminancia(hex: string): number | null {
  const partes = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex);
  if (!partes) return null;
  const [r, g, b] = partes.slice(1).map((par) => canal(parseInt(par, 16) / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const OSCURO = "#000000";
const CLARO = "#ffffff";

/** Color de equipo con la tinta que mejor se lee encima. Si el color no es válido, usa uno neutro. */
export function coloresEquipo(color: string): { fondo: string; tinta: string } {
  const luz = luminancia(color);
  if (luz === null) return { fondo: "#475b6a", tinta: CLARO };
  const contraBlanco = 1.05 / (luz + 0.05);
  const contraOscuro = (luz + 0.05) / (luminancia(OSCURO)! + 0.05);
  return { fondo: color.startsWith("#") ? color : `#${color}`, tinta: contraBlanco >= contraOscuro ? CLARO : OSCURO };
}

const conContraste = (hex: string) => {
  const luz = luminancia(hex);
  return luz !== null && 1.05 / (luz + 0.05) >= 4.5;
};

/** Color de un equipo para llevar texto blanco encima: el principal, o el alterno si el principal es claro. */
export function tonoEquipo({ color, colorAlt }: { color: string; colorAlt: string }): string {
  const elegido = [color, colorAlt].find(conContraste);
  if (!elegido) return "#3b3b42";
  return elegido.startsWith("#") ? elegido : `#${elegido}`;
}
