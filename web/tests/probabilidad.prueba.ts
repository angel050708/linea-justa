import { describe, expect, it } from "vitest";
import { cuotaJusta, cuotaMinima, fraccionBanca, inclinar, leerCuota, normalDiscreta, repartir, valorEsperado, type Distribucion } from "@/lib/probabilidad";
import { columnas } from "@/lib/columnas";

const dado: Distribucion = { minimo: 0, pmf: [0.1, 0.2, 0.3, 0.25, 0.15] };

describe("repartir", () => {
  it("separa por una línea de medio punto sin devoluciones", () => {
    const mas = repartir(dado, 1.5, "mas");
    expect(mas.gana).toBeCloseTo(0.7);
    expect(mas.nula).toBe(0);
    expect(repartir(dado, 1.5, "menos").gana).toBeCloseTo(0.3);
  });
  it("devuelve la apuesta cuando cae justo en una línea entera", () => {
    const { gana, nula, pierde } = repartir(dado, 2, "mas");
    expect([gana, nula, pierde].map((p) => Number(p.toFixed(6)))).toEqual([0.4, 0.3, 0.3]);
  });
  it("cubre las líneas fuera del rango", () => {
    expect(repartir(dado, 10, "mas").gana).toBe(0);
    expect(repartir(dado, -0.5, "mas").gana).toBeCloseTo(1);
  });
  it("respeta un mínimo negativo, como en los márgenes", () => {
    expect(repartir({ minimo: -2, pmf: [0.25, 0.25, 0.25, 0.25] }, -0.5, "mas").gana).toBeCloseTo(0.5);
  });
});

describe("cuotas", () => {
  it("la justa deja el valor esperado en cero, también con devoluciones", () => {
    for (const linea of [1.5, 2]) {
      const reparto = repartir(dado, linea, "mas");
      expect(valorEsperado(reparto, cuotaJusta(reparto)!)).toBeCloseTo(0);
    }
    expect(cuotaJusta(repartir(dado, 2, "mas"))).toBeCloseTo(1.75);
  });
  it("la mínima deja justo la ganancia pedida y es mayor que la justa", () => {
    const reparto = repartir(dado, 1.5, "mas");
    expect(valorEsperado(reparto, cuotaMinima(reparto, 0.05)!)).toBeCloseTo(0.05);
    expect(cuotaMinima(reparto)!).toBeGreaterThan(cuotaJusta(reparto)!);
  });
  it("no inventa precio si nunca gana", () => {
    expect(cuotaJusta({ gana: 0, nula: 0, pierde: 1 })).toBeNull();
  });
  it("sugiere un cuarto de Kelly con tope de 2 % y nunca negativo", () => {
    const pareja = { gana: 0.52, nula: 0, pierde: 0.48 };
    expect(fraccionBanca(pareja, 2)).toBeCloseTo(0.01);
    expect(fraccionBanca({ gana: 0.8, nula: 0, pierde: 0.2 }, 2)).toBe(0.02);
    expect(fraccionBanca(pareja, 1.5)).toBe(0);
  });
  it.each([["1.92", 1.92], ["1,92", 1.92], ["+120", 2.2], ["-110", 1 + 100 / 110], ["−110", 1 + 100 / 110], ["1", null], ["+50", null], ["abc", null], ["", null]])(
    "lee %s", (texto, esperado) => {
      const leida = leerCuota(texto);
      if (esperado === null) expect(leida).toBeNull();
      else expect(leida).toBeCloseTo(esperado);
    },
  );
});

describe("inclinar", () => {
  it.each([["mas", 0.62], ["menos", 0.41]] as const)("lleva %s a la probabilidad publicada y sigue sumando 1", (sentido, objetivo) => {
    const nueva = inclinar(dado, 1.5, sentido, objetivo);
    expect(repartir(nueva, 1.5, sentido).gana).toBeCloseTo(objetivo, 4);
    expect(nueva.pmf.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it("no toca la distribución si no puede llegar", () => {
    expect(inclinar(dado, 10, "mas", 0.5)).toBe(dado);
  });
});

describe("columnas", () => {
  it.each([[dado, 1.5], [normalDiscreta(24, 7, { minimo: 0, sinCero: false }), 24.5], [normalDiscreta(3, 12.6, { sinCero: true }), 0], [dado, 40.5]] as const)(
    "cubren casi todo lo posible y nunca dejan la línea por fuera", (distribucion, linea) => {
      const { desde, hasta, barras } = columnas(distribucion, linea);
      expect(linea).toBeGreaterThan(desde);
      expect(linea).toBeLessThan(hasta);
      expect(barras).toHaveLength(hasta - desde);
      expect(Math.max(...barras.map(({ alto }) => alto))).toBe(100);
      const cubierto = barras.reduce((suma, { valor }) => suma + (distribucion.pmf[valor - distribucion.minimo] ?? 0), 0);
      expect(cubierto).toBeGreaterThan(0.985);
    },
  );
});
