import { describe, expect, it } from "vitest";
import { leerEstrategia, masExacto } from "@/lib/contra-mercado";
import { cuotaJustaDe, describirMovimiento, direccionCuotas, juzgarCuota, leerFiltros, nombreCasa, parametrosDeCuotas, textoDeEjemplo, juzgarParlay } from "@/lib/cuotas";
import { cuotasDemo, evaluarLineasDemo, sugerirDemo } from "@/lib/demo/cuotas";
import { hoyEste } from "@/lib/demo/fecha";
import { detallesDelDia } from "@/lib/demo/partidos";
import { esquemaLineas, esquemaSugerencia } from "@/lib/esquemas";
import { unaDeCada } from "@/lib/formato";
import { esperado, prepararPick } from "@/lib/jugadas";
import { cuotaJusta, valorEsperado } from "@/lib/probabilidad";

const dia = cuotasDemo(new URLSearchParams({ limite: "500" }));

describe("veredicto de una cuota", () => {
  const conProbabilidad = (prob: number, cuota: number) => ({ cuota, cuotaMinima: 1.03 / prob, ev: prob * cuota - 1, probMercado: prob });
  it.each([[0.5, 2.1, "vale"], [0.5, 2.06, "vale"], [0.5, 2.03, "justa"], [0.5, 2, "justa"], [0.5, 1.9, "poco"]] as const)("con %d de probabilidad y cuota %d es %s", (prob, cuota, esperada) => {
    expect(juzgarCuota(conProbabilidad(prob, cuota))).toBe(esperada);
  });
  it("no recomienda un precio que solo el modelo ve bueno", () => {
    expect(juzgarCuota({ ...conProbabilidad(0.5, 2.4), probMercado: null })).toBe("sin_mercado");
    expect(juzgarCuota({ ...conProbabilidad(0.5, 1.8), probMercado: null })).toBe("poco");
  });
  it("saca el precio justo del EV, también con devoluciones", () => {
    const reparto = { gana: 0.45, nula: 0.1, pierde: 0.45 };
    expect(cuotaJustaDe({ cuota: 2.2, ev: valorEsperado(reparto, 2.2), probFinal: 0.45 })).toBeCloseTo(cuotaJusta(reparto)!);
    expect(cuotaJustaDe({ cuota: 2, ev: -1, probFinal: 0 })).toBeNull();
  });
});

describe("textos de precios", () => {
  it("cuenta hacia dónde se movió el dinero", () => {
    expect(describirMovimiento(0.04)).toBe("El dinero se movió hacia aquí (+4 de cada 100)");
    expect(describirMovimiento(-0.03)).toContain("al otro lado (−3");
    expect(describirMovimiento(0.002)).toContain("casi no");
    expect(describirMovimiento(null)).toBeNull();
  });
  it("nombra casas conocidas y desconocidas", () => {
    expect([nombreCasa("kalshi"), nombreCasa("casa_nueva"), nombreCasa("x", [{ id: "x", nombre: "Equis", tipo: "casa", lineas: 1 }])]).toEqual(["Kalshi", "Casa Nueva", "Equis"]);
  });
  it.each([[0.166, "1 de cada 6"], [0.6, "60 de cada 100"], [0.004, "1 de cada 250"], [0, "nunca"]])("dice %d como %s", (probabilidad, texto) => {
    expect(unaDeCada(probabilidad)).toBe(texto);
  });
});

describe("filtros en la dirección", () => {
  it("ignora lo que no entiende", () => {
    expect(leerFiltros({ mercado: "goles", partido: "1;drop", casa: "../x", ventaja: "99", pagina: "-3", fecha: "ayer" })).toEqual({ ventaja: "3", pagina: 1 });
  });
  it("traduce a los parámetros de la API", () => {
    const filtros = leerFiltros({ cuota: "2-3", mercado: "pts", partido: "9001", casa: "kalshi", pagina: "2" });
    expect(parametrosDeCuotas(filtros)).toMatchObject({ cuotaMin: "2", cuotaMax: "3", mercado: "pts", partidoId: "9001", casa: "kalshi", evMin: "0.03", desde: "40" });
    expect(parametrosDeCuotas(leerFiltros({ ventaja: "todo", cuota: "5" }))).toMatchObject({ evMin: undefined, cuotaMin: "5", cuotaMax: undefined });
  });
  it("cambiar un filtro conserva los demás y vuelve a la primera página", () => {
    const filtros = leerFiltros({ cuota: "2-3", mercado: "pts", pagina: "4" });
    expect(direccionCuotas(filtros, { mercado: "reb" })).toBe("/cuotas?cuota=2-3&mercado=reb");
    expect(direccionCuotas(filtros, { mercado: "", cuota: undefined, ventaja: "todo" })).toBe("/cuotas?ventaja=todo");
  });
});

describe("modelo contra mercado", () => {
  const caso = (roi: number, error: number, apuestas = 100) => leerEstrategia({ evMinimo: 0, apuestas, aciertos: 1, unidades: 0, roi, error });
  it("no llama ganancia a lo que puede ser suerte", () => {
    expect([caso(0.019, 0.036), caso(-0.066, 0.012), caso(0.09, 0.02), caso(0.5, 0.1, 0)]).toEqual(["suerte", "perdida", "ganancia", "suerte"]);
  });
  it("dice quién fue más exacto", () => {
    const fila = (logLossModelo: number, logLossMercado: number) => masExacto({ mercado: "pts", muestras: 1, logLossModelo, logLossMercado, logLossMezcla: 0, peso: 0 });
    expect([fila(0.6, 0.58), fila(0.58, 0.6), fila(0.6, 0.6002)]).toEqual(["mercado", "modelo", "parejo"]);
  });
});

describe("esperado", () => {
  const modelo = { puntosLocal: 119, puntosVisita: 113, margen: 6, total: 232, sigmaMargen: 12, sigmaTotal: 18, probLocal: 0.7, ritmo: 100 };
  it("usa el mercado si lo hay y si no el modelo", () => {
    expect(esperado({ ...modelo, final: { margen: 4, total: 230, probLocal: 0.64 } })).toMatchObject({ probLocal: 0.64, puntosLocal: 117, puntosVisita: 113 });
    expect(esperado({ ...modelo, final: null })).toMatchObject({ probLocal: 0.7, puntosLocal: 119 });
  });
});

describe("cuerpos nuevos", () => {
  const candidata = { partidoId: 1, jugadorId: 2, mercado: "pts", lado: "mas", linea: 24.5, cuota: 1.85 };
  const sugerencia = { fecha: null, cuotaObjetivo: 3, patasMax: 4, casa: null, candidatas: [candidata] };
  it("respeta los límites del texto pegado", () => {
    const texto = (valor: string) => esquemaLineas.safeParse({ fecha: "2026-12-22", texto: valor }).success;
    expect([texto("a"), texto("  "), texto("a".repeat(8_001)), texto("a\n".repeat(119) + "a"), texto("a\n".repeat(120) + "a")]).toEqual([true, false, false, true, false]);
  });
  it("valida el parlay por pago", () => {
    const valida = (cambio: object) => esquemaSugerencia.safeParse({ ...sugerencia, ...cambio }).success;
    expect([valida({}), valida({ cuotaObjetivo: 1 }), valida({ patasMax: 1 }), valida({ casa: "a b" }), valida({ candidatas: [{ ...candidata, cuota: 1 }] }), valida({ candidatas: [] })]).toEqual([true, false, false, false, false, false]);
  });
});

describe("datos de ejemplo de cuotas", () => {
  it("hay jugadas que valen y que no, ordenadas por ventaja", () => {
    expect(new Set(dia.lineas.map((una) => juzgarCuota({ ...una, cuota: una.precios[0]!.cuota })))).toEqual(new Set(["vale", "justa", "poco"]));
    expect(dia.lineas.map((una) => una.ev)).toEqual(dia.lineas.map((una) => una.ev).toSorted((a, b) => b - a));
  });
  it("el ejemplo que se carga se reconoce entero", () => {
    const ejemplo = textoDeEjemplo(dia.lineas);
    const { lineas, noReconocidas } = evaluarLineasDemo({ fecha: null, texto: `${ejemplo}\nFulano más de 3.5 rebotes 1.9` });
    expect(lineas).toHaveLength(ejemplo.split("\n").length);
    expect(noReconocidas).toHaveLength(1);
  });
  it("los parlays sugeridos llegan al pago con el máximo de jugadas pedido", () => {
    const { opciones } = sugerirDemo({ fecha: null, cuotaObjetivo: 5, patasMax: 3, casa: null, candidatas: null });
    expect(opciones.length).toBeGreaterThan(0);
    for (const { cuota, patas } of opciones) {
      expect(cuota).toBeGreaterThanOrEqual(4.75);
      expect(patas.length).toBeLessThanOrEqual(3);
    }
  });
  it("los picks de valor llevan casa y pagan más que lo justo; sin precio se marca solo modelo", () => {
    for (const partido of detallesDelDia(hoyEste())) {
      for (const pick of partido.picks) {
        if (pick.tipo === "valor") expect(pick.cuota).toBeGreaterThan(pick.cuotaJusta);
        expect(prepararPick(pick, partido).jugada?.soloModelo).toBe(pick.probMercado === null);
      }
    }
  });
});

describe("juzgarParlay", () => {
  const juzgar = (paga: number) => juzgarParlay({ paga, justa: 2.29, minima: 2.41, ev: paga / 2.29 - 1 });
  it("vale, casi o no, y nunca dice que no con un saldo a favor", () => {
    expect(juzgar(2.5)).toMatchObject({ vale: true, titulo: "Vale la pena." });
    expect(juzgar(2.39).titulo).toBe("Casi, pero no alcanza.");
    expect(juzgar(2.39).detalle).toContain("pide 2.41 o más");
    expect(juzgar(2.1).titulo).toBe("No vale la pena.");
    expect(juzgar(2.1).detalle).toContain("−8.3 por cada 100");
  });
});
