import { describe, expect, it } from "vitest";
import type { PartidoVivo, Pick } from "@/lib/contrato";
import { mejoresPrimero } from "@/lib/jugadas";
import { historiaDeTramo, loQueNecesita, momento, racha, yaEmpezo } from "@/lib/vivo";

describe("momento", () => {
  it.each([
    [{ estado: "en_vivo", periodo: 2, reloj: "6:00" }, "2.º cuarto, 6:00"],
    [{ estado: "en_vivo", periodo: 3, reloj: "0:42" }, "3.er cuarto, 0:42"],
    [{ estado: "descanso", periodo: 2, reloj: "" }, "Medio tiempo"],
    [{ estado: "descanso", periodo: 1, reloj: "" }, "Fin del 1.er cuarto"],
    [{ estado: "en_vivo", periodo: 5, reloj: "3:00" }, "Prórroga, 3:00"],
    [{ estado: "final", periodo: 4, reloj: "" }, "Final"],
  ] as const)("%o", (partido, texto) => expect(momento(partido)).toBe(texto));
});

describe("lo que ya empezó", () => {
  it("se decide por la hora de inicio", () => {
    const ahora = Date.parse("2026-12-22T01:00:00Z");
    expect(yaEmpezo("2026-12-22T00:59:00Z", ahora)).toBe(true);
    expect(yaEmpezo("2026-12-22T01:01:00Z", ahora)).toBe(false);
  });
  it("va al final aunque sea la mejor", () => {
    const pick = (id: number, minutos: number, ev: number) => ({ id, tipo: "valor", ev, inicio: new Date(Date.now() + minutos * 60_000).toISOString() }) as Pick;
    expect(mejoresPrimero([pick(1, -10, 0.5), pick(2, 60, 0.1)]).map((uno) => uno.id)).toEqual([2, 1]);
  });
});

it("cuenta la historia de un tramo sobre 100", () => {
  expect(historiaDeTramo({ desde: 4, hasta: 6, jugadas: 1000, salieron: 180, roi: -0.12 })).toBe(
    "De cada 100 jugadas que pagaban entre 4 y 6 salieron 18, y a la larga se perdieron 12 de cada 100 apostados.",
  );
});

describe("racha", () => {
  const marcas = (...lista: [visita: number, local: number][]) => lista.map(([visita, local]) => ({ visita, local }));
  it("cuenta los puntos seguidos hasta que anota el otro", () => {
    expect(racha(marcas([80, 90], [80, 88], [80, 88], [80, 85], [80, 82], [78, 82]))).toEqual({ lado: "local", puntos: 8 });
    expect(racha(marcas([87, 82], [84, 82], [81, 82], [81, 80]))).toEqual({ lado: "visita", puntos: 6 });
  });
  it("calla si es corta o no hay jugadas", () => {
    expect(racha(marcas([80, 85], [80, 82], [78, 82]))).toBeNull();
    expect(racha([])).toBeNull();
  });
});

it("dice por cuánto tiene que ganar el que va abajo", () => {
  const partido = (local: number, visita: number) => ({ estado: "en_vivo", periodo: 3, marcador: { local, visita }, local: { nombre: "Thunder" }, visita: { nombre: "Nuggets" } }) as PartidoVivo;
  expect(loQueNecesita(partido(84, 81))).toBe("Nuggets necesita ganar lo que queda por 4.");
  expect(loQueNecesita(partido(70, 71))).toBe("Thunder necesita ganar lo que queda por 2.");
  expect(loQueNecesita(partido(70, 70))).toContain("Empatados");
  expect(loQueNecesita({ ...partido(1, 2), estado: "final" })).toBeNull();
});
