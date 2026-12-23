/** Imágenes para compartir, dibujadas en el teléfono de quien comparte: nada pasa por el servidor. */
export type Tarjeta =
  | { tipo: "partido"; visita: Bando; local: Bando; momento: string; probLocal: number | null }
  | { tipo: "jugada"; tono?: string; sujeto: string; apuesta: string; detalle: string; prob: number; minima: number | null }
  | { tipo: "parlay"; patas: { sujeto: string; apuesta: string; tono?: string }[]; prob: number; paga: number | null; minima: number };
interface Bando {
  nombre: string;
  tono: string;
  puntos: number | null;
}

const LADO = 1080;
const MARGEN = 72;
const NEUTRO = "#17171a";
const ANCHO_APUESTA = 590;

export function dibujar(lienzo: HTMLCanvasElement, tarjeta: Tarjeta) {
  lienzo.width = LADO;
  lienzo.height = LADO;
  const g = lienzo.getContext("2d")!;
  const raiz = getComputedStyle(document.documentElement);
  const letra = (peso: number, tamano: number, familia: "--cartel" | "--letra") => `${peso} ${tamano}px ${raiz.getPropertyValue(familia)}, sans-serif`;
  const texto = (que: string, x: number, y: number, fuente: string, alinear: CanvasTextAlign = "left", ancho = LADO - MARGEN * 2) => {
    g.font = fuente;
    g.textAlign = alinear;
    g.fillStyle = "#fff";
    g.fillText(que, x, y, ancho);
  };
  if (tarjeta.tipo === "partido") {
    const { visita, local, momento, probLocal } = tarjeta;
    const medio = LADO / 2;
    g.fillStyle = visita.tono;
    g.fillRect(0, 0, medio, LADO);
    g.fillStyle = local.tono;
    g.fillRect(medio, 0, medio, LADO);
    for (const [equipo, x, alinear] of [[visita, MARGEN, "left"], [local, LADO - MARGEN, "right"]] as const) {
      texto(equipo.nombre, x, 190, letra(900, 104, "--cartel"), alinear, medio - MARGEN * 1.5);
      if (equipo.puntos !== null) texto(String(equipo.puntos), x, 580, letra(900, 390, "--cartel"), alinear, medio - MARGEN * 1.25);
    }
    if (probLocal !== null) {
      const corte = LADO * (1 - probLocal);
      g.fillStyle = visita.tono;
      g.fillRect(0, 710, corte, 170);
      g.fillStyle = local.tono;
      g.fillRect(corte, 710, LADO - corte, 170);
      g.fillStyle = "#fff";
      g.fillRect(corte - 5, 710, 10, 170);
      const deLocal = probLocal >= 0.5;
      texto(`${(deLocal ? local : visita).nombre} gana ${Math.round(Math.max(probLocal, 1 - probLocal) * 100)} de 100`, corte + (deLocal ? 32 : -32), 810, letra(750, 44, "--letra"), deLocal ? "left" : "right", LADO * Math.max(probLocal, 1 - probLocal) - 72);
    }
    g.fillStyle = "#000";
    g.fillRect(0, 880, LADO, 200);
    texto(momento, LADO - MARGEN, 1000, letra(750, 44, "--letra"), "right", 480);
  } else if (tarjeta.tipo === "parlay") {
    dibujarParlay(g, tarjeta, letra, texto);
  } else {
    const { tono, sujeto, apuesta, detalle, prob, minima } = tarjeta;
    g.fillStyle = tono ?? NEUTRO;
    g.fillRect(0, 0, LADO, LADO);
    texto(sujeto, MARGEN, 140, letra(750, 56, "--letra"));
    texto(detalle, MARGEN, 204, letra(550, 40, "--letra"));
    renglones(g, apuesta, letra(900, 176, "--cartel"), LADO - MARGEN * 2).slice(0, 3).forEach((renglon, i) => texto(renglon, MARGEN, 380 + i * 156, letra(900, 176, "--cartel")));
    const ancho = LADO - MARGEN * 2;
    g.fillStyle = "rgb(255 255 255 / 0.3)";
    g.fillRect(MARGEN, 740, ancho, 64);
    g.fillStyle = "#fff";
    g.fillRect(MARGEN, 740, ancho * prob, 64);
    texto(`Sale ${Math.round(prob * 100)} de 100${minima ? `. Vale desde ${(Math.ceil(minima * 100 - 0.05) / 100).toFixed(2)}` : ""}`, MARGEN, 862, letra(750, 44, "--letra"));
    g.fillStyle = "#000";
    g.fillRect(0, 910, LADO, 170);
  }
  const base = tarjeta.tipo === "partido" ? 1004 : 1018;
  g.font = letra(900, 76, "--cartel");
  const primera = g.measureText("Línea").width;
  texto("Línea", MARGEN, base, letra(900, 76, "--cartel"));
  g.fillRect(MARGEN + primera + 12, base - 60, 9, 72);
  texto("Justa", MARGEN + primera + 33, base, letra(900, 76, "--cartel"));
  if (tarjeta.tipo !== "partido") texto("Es probabilidad, no garantía. +18", LADO - MARGEN, base - 6, letra(600, 34, "--letra"), "right", 560);
}

type Letra = (peso: number, tamano: number, familia: "--cartel" | "--letra") => string;
type Texto = (que: string, x: number, y: number, fuente: string, alinear?: CanvasTextAlign, ancho?: number) => void;

/** Una franja por jugada con el color de su equipo; abajo, cada cuánto sale junto. */
function dibujarParlay(g: CanvasRenderingContext2D, { patas, prob, paga, minima }: Extract<Tarjeta, { tipo: "parlay" }>, letra: Letra, texto: Texto) {
  g.fillStyle = "#000";
  g.fillRect(0, 0, LADO, LADO);
  const alto = Math.min(150, 640 / patas.length);
  const grande = Math.min(76, alto * 0.62);
  patas.forEach(({ sujeto, apuesta, tono }, i) => {
    g.fillStyle = tono ?? NEUTRO;
    g.fillRect(0, i * alto, LADO, alto - 4);
    const base = i * alto + alto / 2 + grande * 0.33;
    // Lo largo se achica; apretarlo con el ancho máximo deforma las letras.
    g.font = letra(900, grande, "--cartel");
    const cabe = Math.min(1, ANCHO_APUESTA / g.measureText(apuesta).width);
    texto(apuesta, MARGEN, base, letra(900, grande * cabe, "--cartel"));
    texto(sujeto, LADO - MARGEN, base, letra(650, Math.min(40, grande * 0.6), "--letra"), "right", 320);
  });
  texto(prob > 0.4 ? `Sale ${Math.round(prob * 100)} de 100` : `Sale 1 de cada ${Math.round(1 / prob)}`, MARGEN, 800, letra(900, 150, "--cartel"));
  texto(paga ? `Paga ${paga.toFixed(2)}` : `Vale desde ${(Math.ceil(minima * 100 - 0.05) / 100).toFixed(2)}`, MARGEN, 872, letra(750, 48, "--letra"));
}

function renglones(g: CanvasRenderingContext2D, texto: string, fuente: string, ancho: number): string[] {
  g.font = fuente;
  return texto.split(" ").reduce<string[]>((lista, palabra) => {
    const junto = lista.length ? `${lista.at(-1)} ${palabra}` : palabra;
    return lista.length && g.measureText(junto).width <= ancho ? [...lista.slice(0, -1), junto] : [...lista, palabra];
  }, []);
}
