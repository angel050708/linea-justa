// Comprueba en un navegador real lo que se mueve y lo que se toca. En el VPS: node propuesta/prueba.mjs
import assert from "node:assert/strict";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const base = new URL("./index.html", import.meta.url).href;
const navegador = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const abrir = async (ruta, { ancho = 390, extra = "", ...opciones } = {}) => {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 844 }, ...opciones });
  const pagina = await contexto.newPage();
  await pagina.goto(`${base}?quieto=1${extra}${ruta}`);
  await pagina.evaluate(() => document.fonts.ready);
  return pagina;
};
const casos = {
  async "la línea corre y el marcador rueda"() {
    const p = await abrir("#/hoy");
    const mueve = await p.evaluate(() => {
      document.querySelector('[data-accion="siguiente"]').click();
      return document.getAnimations().map((a) => a.transitionProperty ? `${a.effect.target.className} ${a.transitionProperty}` : "rueda");
    });
    for (const esperado of ["visita transform", "raya transform", "rueda"]) assert.ok(mueve.includes(esperado), `falta ${esperado}: ${mueve}`);
  },
  async "con movimiento reducido llega de una vez"() {
    const p = await abrir("#/hoy", { reducedMotion: "reduce" });
    await p.getByRole("button", { name: "Siguiente jugada" }).click();
    await p.waitForTimeout(60);
    assert.equal(await p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length), 0);
  },
  async "tocar precios arma un parlay y seguirlo lo lleva a Mías"() {
    const p = await abrir("#/jugadas");
    await p.locator(".jugada .precio").nth(0).click();
    await p.locator(".jugada .precio").nth(1).click();
    await p.getByRole("button", { name: /Parlay de 2/ }).click();
    await p.getByRole("button", { name: "Seguirla en vivo" }).click();
    await p.getByRole("heading", { name: "Parlay nuevo" }).waitFor();
  },
  async "la línea se mueve con el teclado y con el dedo"() {
    const p = await abrir("#/jugadas"), palo = p.getByRole("slider");
    await palo.focus();
    await p.keyboard.press("ArrowRight");
    assert.equal(await palo.getAttribute("aria-valuenow"), "10.5");
    const caja = await p.locator(".columnas").boundingBox();
    await p.mouse.move(caja.x + caja.width / 2, caja.y + 40);
    await p.mouse.down();
    await p.mouse.move(caja.x + caja.width * 0.7, caja.y + 40, { steps: 5 });
    await p.mouse.up();
    assert.ok(Number(await palo.getAttribute("aria-valuenow")) > 12);
  },
  async "aguanta nombres largos, 130 puntos y pantallas de 320"() {
    const todas = [];
    await Promise.all([320, 390, 768, 1024, 1440, 1920].map(async (ancho) => { for (const ruta of ["#/hoy", "#/partido/1", "#/jugador/zuniga", "#/mias", "#/jugadas"]) {
      const p = await abrir(ruta, { ancho, extra: "&extremo=1" });
      const mal = await p.evaluate(() => {
        const sale = [...document.querySelectorAll(".cruce > div, .portada h1, .jugada, .mia")].filter((n) => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > innerWidth + 1).map((n) => n.className || n.tagName);
        for (const c of document.querySelectorAll(".cruce")) { const [a, m, b] = [...c.children].map((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); }); if (a.right > m.left + 1 || m.right > b.left + 1) sale.push("choque en la franja"); }
        return document.documentElement.scrollWidth > innerWidth ? [...sale, "página"] : sale;
      });
      if (mal.length) todas.push(`${ruta} a ${ancho}: ${mal.join(", ")}`);
      await p.context().close();
    } }));
    assert.equal(todas.join("\n"), "");
  },
  async "accesible en claro y oscuro"() {
    const fallas = [];
    await Promise.all(["claro", "oscuro"].map(async (tema) => {
      for (const ruta of ["#/hoy", "#/partido/1", "#/jugadas", "#/jugadas/arriesgadas", "#/mias", "#/explorar", "#/jugador/zuniga", "#/cuenta"]) {
        const p = await abrir(ruta, { extra: `&tema=${tema}&boleta=p2,p3&abierta`, reducedMotion: "reduce" });
        for (const v of (await new AxeBuilder({ page: p }).analyze()).violations) fallas.push(`${v.id} ${ruta} ${tema}: ${v.nodes.slice(0, 1).map((n) => n.target + " " + (n.any[0]?.message ?? "")).join(" | ")}`);
        await p.context().close();
      }
    }));
    assert.equal(fallas.sort().join("\n"), "");
  },
};
const resultados = await Promise.all(Object.entries(casos).map(async ([nombre, caso]) => {
  try { await caso(); return `ok     ${nombre}`; } catch (e) { process.exitCode = 1; return `FALLA  ${nombre}\n       ${e.message.slice(0, 1500)}`; }
}));
console.log(resultados.join("\n"));
await navegador.close();
