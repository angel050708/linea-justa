import { expect, it } from "vitest";
import { tonoEquipo } from "@/lib/color";
import { EQUIPOS } from "@/lib/demo/equipos";

const luz = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((suma, c, i) => suma + c * [0.2126, 0.7152, 0.0722][i]!, 0);

it("el blanco se lee sobre los 30 equipos", () => {
  for (const equipo of EQUIPOS) expect(1.05 / (luz(tonoEquipo(equipo)) + 0.05), equipo.nombre).toBeGreaterThanOrEqual(4.5);
});
it("sin color válido usa uno neutro", () => expect(tonoEquipo({ color: "", colorAlt: "ffffff" })).toBe("#3b3b42"));
