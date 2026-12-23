import { describe, expect, it } from "vitest";
import { describirApuesta, distribucionDePata, fichaDe, pataDe, prepararPick } from "@/lib/jugadas";
import { cuotaMinima, repartir } from "@/lib/probabilidad";
import { hoyEste } from "@/lib/demo/fecha";
import { detallesDelDia } from "@/lib/demo/partidos";
import { coloresEquipo } from "@/lib/color";
import { cambio, cuotaMinimaTexto } from "@/lib/formato";

const partidos = detallesDelDia(hoyEste());
const pares = partidos.flatMap((partido) => partido.picks.map((pick) => ({ pick, partido })));

describe("datos de ejemplo", () => {
  it("trae tres partidos con ocho jugadores o más y los tres tipos de pick", () => {
    expect(partidos).toHaveLength(3);
    for (const { proyecciones } of partidos) expect(new Set(proyecciones.map((una) => una.jugador.id)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(pares.map(({ pick }) => pick.tipo))).toEqual(new Set(["valor", "referencia", "arriesgado"]));
  });
  it("cada distribución suma 1", () => {
    for (const { pmf } of partidos.flatMap((partido) => partido.proyecciones)) expect(pmf.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
  });
});

describe("prepararPick", () => {
  it("el explorador abre con la probabilidad, la cuota mínima y la jugada publicadas", () => {
    for (const { pick, partido } of pares) {
      const { jugada, evMinimo } = prepararPick(pick, partido);
      const reparto = repartir(jugada!.distribucion, jugada!.umbral, jugada!.sentido);
      expect(reparto.gana).toBeCloseTo(pick.probFinal, 2);
      expect(cuotaMinima(reparto, evMinimo)).toBeCloseTo(pick.cuotaMinima, 1);
      expect(pataDe(jugada!, jugada!.umbral, jugada!.sentido)).toMatchObject({ mercado: pick.mercado, lado: pick.lado, linea: pick.linea });
    }
  });
  it("sin distribución conserva el texto del pick", () => {
    expect(prepararPick(pares[0]!.pick, undefined)).toMatchObject({ jugada: null });
  });
});

describe("ficha", () => {
  const equipos = { 1: { abrev: "BOS", tono: "#007a33" } };
  const jugador = { id: 10, nombre: "Uno", posicion: "G" as const, equipoId: 1, dorsal: "00" };
  it("lleva el dorsal del jugador tal como se escribe", () => {
    expect(fichaDe({ jugador, equipoId: 1 }, equipos)).toEqual({ abrev: "BOS", tono: "#007a33", dorsal: "00" });
    const { pick, partido } = pares.find((uno) => uno.pick.jugador?.dorsal)!;
    expect(prepararPick(pick, partido).equipo?.dorsal).toBe(pick.jugador!.dorsal);
  });
  it("sin dorsal o sin jugador queda la sigla, y sin equipo no hay ficha", () => {
    expect(fichaDe({ jugador: { ...jugador, dorsal: null }, equipoId: 1 }, equipos)?.dorsal).toBeNull();
    expect(fichaDe({ jugador: null, equipoId: 1 }, equipos)).toMatchObject({ abrev: "BOS", dorsal: undefined });
    expect(fichaDe({ jugador: null, equipoId: null }, equipos)).toBeNull();
  });
});

describe("hándicap", () => {
  const partido = partidos[0]!;
  const base = { partidoId: partido.id, jugadorId: null, mercado: "handicap" as const };
  const gana = (lado: "local" | "visita", linea: number) => {
    const corte = distribucionDePata({ ...base, lado, linea }, partido)!;
    return repartir(corte.distribucion, corte.umbral, corte.sentido);
  };
  it("los dos lados de la misma línea se complementan", () => {
    expect(gana("local", -4.5).gana + gana("visita", 4.5).gana).toBeCloseTo(1);
  });
  it("dar más puntos baja la probabilidad", () => {
    expect(gana("local", -8.5).gana).toBeLessThan(gana("local", -4.5).gana);
    expect(gana("visita", 8.5).gana).toBeGreaterThan(gana("visita", 4.5).gana);
  });
  it("se escribe con el signo del equipo elegido", () => {
    expect(describirApuesta({ mercado: "handicap", lado: "visita", linea: 4.5 }, { local: "OKC", visita: "DEN" })).toBe("DEN +4.5");
  });
});

describe("formato", () => {
  it("redondea la cuota mínima hacia arriba", () => {
    expect(cuotaMinimaTexto(1.912)).toBe("1.92");
    expect(cuotaMinimaTexto(1.91)).toBe("1.91");
  });
  it("escribe los cambios con signo", () => {
    expect([1.06, 0.94, 1.001].map((indice) => cambio(indice))).toEqual(["+6\u00a0%", "−6\u00a0%", "0\u00a0%"]);
  });
  it("elige tinta legible para cualquier color de equipo", () => {
    expect(coloresEquipo("#fdb927").tinta).toBe("#000000");
    expect(coloresEquipo("0c2340")).toEqual({ fondo: "#0c2340", tinta: "#ffffff" });
    expect(coloresEquipo("rojo").fondo).toBe("#475b6a");
  });
});
