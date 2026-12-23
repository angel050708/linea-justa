import { describe, expect, it } from "vitest";
import type { JugadorVivo, PartidoVivoDetalle } from "@/lib/contrato";
import type { Pata } from "@/lib/jugadas";
import { avanceDe } from "@/lib/mias";

const jugador = { jugador: { id: 7 }, min: 30, pts: 24, reb: 8, ast: 6, fg3: 3, stl: 1, blk: 0, tov: 2 } as JugadorVivo;
const partido = (cambios: Partial<PartidoVivoDetalle> = {}) => ({ estado: "en_vivo", marcador: { local: 84, visita: 81 }, jugadores: [jugador], ...cambios }) as PartidoVivoDetalle;
const final = (cambios: Partial<PartidoVivoDetalle> = {}) => partido({ estado: "final", ...cambios });
const pata = (mercado: Pata["mercado"], lado: Pata["lado"], linea: number | null): Pata => ({ partidoId: 1, jugadorId: 7, mercado, lado, linea });
const leer = (una: Pata, donde = partido()) => {
  const avance = avanceDe(una, donde);
  return avance && [avance.actual, avance.resultado, avance.texto];
};

describe("cómo va una jugada", () => {
  it.each([
    [pata("pts", "mas", 26.5), ["24", "pendiente", "Le faltan 3"]],
    [pata("pts", "mas", 24), ["24", "pendiente", "Le falta 1"]],
    [pata("pts", "mas", 23.5), ["24", "gana", "Ya salió"]],
    [pata("reb", "menos", 9.5), ["8", "pendiente", "Puede hacer 1 más"]],
    [pata("reb", "menos", 9), ["8", "pendiente", "Una más y se pasa"]],
    [pata("reb", "menos", 7.5), ["8", "pierde", "Se pasó"]],
    [pata("pra", "mas", 40.5), ["38", "pendiente", "Le faltan 3"]],
    [pata("total", "mas", 220.5), ["165", "pendiente", "Le faltan 56"]],
    [pata("ganador", "local", null), ["+3", "pendiente", "Va arriba por 3"]],
    [pata("ganador", "visita", null), ["−3", "pendiente", "Va abajo por 3"]],
    [pata("handicap", "visita", 4.5), ["−3", "pendiente", "Le sobran 1.5"]],
    [pata("handicap", "local", -3), ["+3", "pendiente", "Justo en la línea"]],
  ] as const)("en juego: %o", (una, esperado) => expect(leer(una)).toEqual(esperado));

  it.each([
    [pata("pts", "mas", 26.5), "pierde"], [pata("pts", "menos", 26.5), "gana"], [pata("pts", "mas", 24), "nula"],
    [pata("ganador", "local", null), "gana"], [pata("handicap", "local", -3), "nula"], [pata("handicap", "local", -4.5), "pierde"],
  ] as const)("terminado: %o da %s", (una, esperado) => expect(avanceDe(una, final())?.resultado).toBe(esperado));

  it("si no jugó, se devuelve", () => {
    expect(leer(pata("pts", "menos", 10.5), final({ jugadores: [{ ...jugador, jugador: { ...jugador.jugador, id: 8 } }] }))).toEqual(["–", "nula", "No jugó"]);
  });
  it("sin estadísticas del partido, no afirma nada", () => {
    expect(leer(pata("pts", "menos", 10.5), final({ jugadores: [] }))).toBeNull();
  });
  it("antes de empezar no hay nada que contar", () => {
    expect(avanceDe(pata("pts", "mas", 1.5), partido({ estado: "programado", marcador: null }))).toBeNull();
  });
  it("el dibujo cruza la línea justo cuando la jugada sale", () => {
    for (const linea of [0.5, 9.5, 23.5, 24.5, 60.5]) {
      const avance = avanceDe(pata("pts", "mas", linea), partido())!;
      expect(avance.lleno > avance.linea).toBe(avance.resultado === "gana");
      expect(avance.lleno).toBeLessThanOrEqual(100);
    }
  });
});
