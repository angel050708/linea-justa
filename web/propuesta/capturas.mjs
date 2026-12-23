// Fotos del prototipo a 390 y 1440. Se corre en el VPS: node propuesta/capturas.mjs [pantalla ...]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const RUTAS = {
  hoy: "#/hoy", partido: "#/partido/1", jugadas: "#/jugadas", comparar: "#/jugadas/comparar", arriesgadas: "#/jugadas/arriesgadas",
  "tu-casa": "#/jugadas/tu-casa", aciertos: "#/jugadas/aciertos", mias: "#/mias", explorar: "#/explorar", jugador: "#/jugador/zuniga", cuenta: "#/cuenta",
};
const pedidas = process.argv.slice(2), base = new URL("./index.html", import.meta.url).href;
mkdirSync("capturas", { recursive: true });
const navegador = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const problemas = [];

await Promise.all([[390, 844], [1440, 900]].flatMap(([ancho, alto]) => ["claro", "oscuro"].map(async (tema) => {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, deviceScaleFactor: ancho === 390 ? 2 : 1, reducedMotion: "reduce" });
  for (const [nombre, ruta] of Object.entries(RUTAS).filter(([n]) => !pedidas.length || pedidas.includes(n))) {
    const pagina = await contexto.newPage(), donde = `${nombre}-${ancho}-${tema}`;
    pagina.on("pageerror", (e) => problemas.push(`${donde}: ${e.message}`));
    await pagina.goto(`${base}?tema=${tema}&quieto=1&paso=6${nombre === "jugadas" ? "&boleta=p1,p2" : ""}${ruta}`);
    await pagina.evaluate(() => document.fonts.ready);
    const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sobra > 0) problemas.push(`${donde}: se sale ${sobra}px`);
    await pagina.screenshot({ path: `capturas/${donde}.png` });
    await pagina.screenshot({ path: `capturas/${donde}-todo.png`, fullPage: true });
    await pagina.close();
  }
})));
await navegador.close();
console.log(problemas.length ? problemas.join("\n") : "sin errores ni desbordes");
