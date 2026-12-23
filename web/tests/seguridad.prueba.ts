import { describe, expect, it } from "vitest";
import { leerEntorno } from "@/lib/entorno";
import { esquemaEscenario, esquemaParlay } from "@/lib/esquemas";
import { ipDe } from "@/lib/ip";
import { conFormaDeToken } from "@/lib/token";

describe("token de sesión", () => {
  it("solo acepta la forma que entrega la API", () => {
    expect(conFormaDeToken("aB3_-".repeat(8) + "xyz")).toBe(true);
    for (const malo of [undefined, "", "x".repeat(42), "x".repeat(44), `${"x".repeat(42)}.`, `${"x".repeat(42)}\n`, "x".repeat(42) + "ñ"]) expect(conFormaDeToken(malo)).toBe(false);
  });
});

describe("IP de quien llama", () => {
  const ip = (valor: string | null) => ipDe({ get: () => valor });
  it("usa el último salto, que es el nuestro, y agrupa IPv6 por red", () => {
    expect(ip("1.2.3.4, 203.0.113.7")).toBe("203.0.113.7");
    expect(ip("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2");
    expect(ip("2001:db8::abcd")).toBe("2001:db8:0:0");
    expect(ip("2001:0DB8:0000:0000:1:2:3:4")).toBe("2001:db8:0:0");
    expect(ip("::ffff:203.0.113.7")).toBe("::ffff:203.0.113.7");
    expect(ip(null)).toBe("desconocida");
  });
});

describe("configuración", () => {
  const base = { APP_URL: "https://ejemplo.com", API_URL: "http://api:8000/v1", CLAVE_INTERNA: "c".repeat(20) };
  it("acepta la completa", () => {
    expect(leerEntorno(base)).toMatchObject({ appUrl: "https://ejemplo.com", local: false, datosDemo: false });
  });
  it.each(["APP_URL", "API_URL", "CLAVE_INTERNA"])("no arranca sin %s", (campo) => {
    expect(() => leerEntorno({ ...base, [campo]: undefined })).toThrow(campo);
  });
  it("no permite http ni datos de ejemplo fuera de localhost", () => {
    expect(() => leerEntorno({ ...base, APP_URL: "http://ejemplo.com" })).toThrow("https");
    expect(() => leerEntorno({ ...base, DATOS_DEMO: "1" })).toThrow("localhost");
    expect(() => leerEntorno({ ...base, DATOS_DEMO: "1", APP_URL: "http://localhost.ejemplo.com" })).toThrow();
    expect(leerEntorno({ ...base, DATOS_DEMO: "1", APP_URL: "http://localhost:3000" }).datosDemo).toBe(true);
  });
  it("la demo pública no necesita API ni clave, y solo se abre si se pide con su nombre", () => {
    expect(leerEntorno({ APP_URL: "https://demo.ejemplo.com", DATOS_DEMO: "publica" })).toMatchObject({ datosDemo: true, demoPublica: true, apiUrl: "" });
    expect(leerEntorno(base).demoPublica).toBe(false);
    expect(leerEntorno({ APP_URL: "http://localhost:3000", DATOS_DEMO: "1" }).demoPublica).toBe(false);
  });
});

describe("cuerpos de las solicitudes", () => {
  const prop = { partidoId: 1, jugadorId: 2, mercado: "pts", lado: "mas", linea: 24.5 };
  const ganador = { partidoId: 1, jugadorId: null, mercado: "ganador", lado: "local", linea: null };
  it("acepta jugadas completas", () => {
    expect(esquemaParlay.safeParse({ patas: [prop, ganador], cuota: 3.4 }).success).toBe(true);
  });
  it.each([
    { ...prop, lado: "local" }, { ...prop, jugadorId: null }, { ...prop, linea: null }, { ...prop, linea: 24.3 }, { ...prop, extra: 1 }, { ...ganador, linea: 2 }, { ...ganador, jugadorId: 4 },
  ])("rechaza una jugada incoherente %#", (mala) => {
    expect(esquemaParlay.safeParse({ patas: [prop, mala], cuota: null }).success).toBe(false);
  });
  it("no deja a un jugador fuera y dentro a la vez", () => {
    expect(esquemaEscenario.safeParse({ partidoId: 1, fuera: [5], juegan: [5] }).success).toBe(false);
  });
});
