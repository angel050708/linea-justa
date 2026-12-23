// Recorre la versión compilada con una copia de los datos reales y cuentas de prueba. Se corre con tools/ensayo.sh.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const CLAVE = process.env.CLAVE_ENSAYO;
const base = "http://localhost:3000";
const servidor = spawn("node", [".next/standalone/server.js"], {
  env: { ...process.env, PORT: "3000", HOSTNAME: "127.0.0.1", APP_URL: base }, stdio: ["ignore", "ignore", "inherit"],
});
// La web arranca en un segundo; la API tarda un poco más en cargar.
for (let i = 0; i < 120 && !(await fetch(`${process.env.API_URL.replace("/v1", "")}/salud`, { headers: { "X-Clave-Interna": process.env.CLAVE_INTERNA } }).catch(() => null))?.ok; i += 1) await new Promise((listo) => setTimeout(listo, 250));
for (let i = 0; i < 60 && !(await fetch(`${base}/api/salud`).catch(() => null))?.ok; i += 1) await new Promise((listo) => setTimeout(listo, 250));
mkdirSync("capturas/real", { recursive: true });
const navegador = await chromium.launch();
const problemas = [];
await Promise.all([[390, 844, "dark"], [1440, 900, "light"]].map(async ([width, height, colorScheme]) => {
  const contexto = await navegador.newContext({ viewport: { width, height }, colorScheme, reducedMotion: "reduce", locale: "es-HN", timezoneId: "America/Tegucigalpa" });
  const pagina = await contexto.newPage();
  pagina.on("pageerror", (error) => problemas.push(`${width} ${pagina.url()}: ${error.message}`));
  pagina.on("console", (mensaje) => mensaje.type() === "error" && problemas.push(`${width} ${pagina.url()}: ${mensaje.text()}`));
  await pagina.goto(`${base}/ingresar`);
  await pagina.getByLabel("Usuario").fill("angel");
  await pagina.getByLabel("Contraseña").fill(CLAVE);
  await pagina.getByRole("button", { name: "Entrar" }).click();
  await pagina.waitForURL(`${base}/`);
  const partidos = await pagina.locator("a[href^='/partidos/']").evaluateAll((enlaces) => enlaces.map((uno) => [uno.dataset.estado, uno.getAttribute("href")]));
  const deEstado = (estado) => partidos.find(([suyo]) => suyo === estado)?.[1];
  const rutas = { hoy: "/", vivo: deEstado("en_vivo"), programado: deEstado("programado"), final: deEstado("final"), picks: "/picks", cuotas: "/cuotas", parlays: "/parlays", rendimiento: "/rendimiento", mias: "/mias", cuenta: "/cuenta", administracion: "/administracion", jugadores: "/jugadores", jugador: null, ayer: (await pagina.getByRole("navigation", { name: "Cambiar de día" }).locator("a:has(+ [aria-current])").getAttribute("href")) };
  for (const [nombre, ruta] of Object.entries(rutas)) {
    if (nombre === "ayer") {
      await pagina.goto(`${base}/jugadores`);
      const jugador = await pagina.locator("ol a[href^='/jugadores/']").first().getAttribute("href");
      await pagina.goto(base + jugador);
      await pagina.waitForTimeout(400);
      await pagina.screenshot({ path: `capturas/real/jugador-${width}.png`, fullPage: true });
    }
    if (nombre === "jugador") continue;
    if (!ruta) { problemas.push(`${width}: hoy no hay ninguno ${nombre}`); continue; }
    await pagina.goto(base + ruta);
    await pagina.waitForTimeout(400);
    const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (sobra > 0) problemas.push(`${width} ${ruta}: se sale ${sobra}px`);
    if (await pagina.getByText(/No se pudo cargar|Esta pantalla falló/).count()) problemas.push(`${width} ${ruta}: no cargó`);
    await pagina.screenshot({ path: `capturas/real/${nombre}-${width}.png`, fullPage: ["hoy", "vivo", "ayer", "parlays"].includes(nombre) });
  }
}));

// Una persona nueva, del plan gratis, de punta a punta con datos reales.
const origen = { origin: base };
const dueno = await navegador.newContext();
const suya = await dueno.newPage();
await suya.goto(`${base}/ingresar`);
await suya.getByLabel("Usuario").fill("angel");
await suya.getByLabel("Contraseña").fill(CLAVE);
await suya.getByRole("button", { name: "Entrar" }).click();
await suya.waitForURL(`${base}/`);
const { codigo } = await (await dueno.request.post(`${base}/api/admin/invitaciones`, { headers: origen, data: { usos: 1, diasPro: 0, vence: null } })).json();
const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 } });
const pagina = await contexto.newPage();
await pagina.goto(`${base}/registrarse?invitacion=${codigo}`);
for (const [campo, valor] of [["Cómo te llamas", "Prueba"], ["Usuario", "prueba.ensayo"]]) await pagina.getByLabel(campo).fill(valor);
await pagina.getByLabel(/^Contraseña/).fill("Balon-Naranja-77");
await pagina.getByLabel("Tengo 18 años o más").check();
await pagina.getByRole("button", { name: "Crear cuenta" }).click();
await pagina.waitForURL(`${base}/`);
const medir = async (de, ruta) => { const r = await de.request.get(base + ruta); return { estado: r.status(), texto: await r.text() }; };
for (const ruta of ["/", "/picks", "/cuotas", "/parlays", "/mias", "/cuenta", "/cuotas/tu-casa"]) {
  await pagina.goto(base + ruta);
  if (await pagina.getByText(/No se pudo cargar|Esta pantalla falló/).count()) problemas.push(`gratis ${ruta}: no cargó`);
  await pagina.screenshot({ path: `capturas/real/gratis${ruta.replaceAll("/", "-")}.png` });
}
const cuantas = async (de) => ((await medir(de, "/cuotas")).texto.match(/aria-expanded/g) ?? []).length;
const [conPro, gratis] = [await cuantas(dueno), await cuantas(contexto)];
if (gratis > 5) problemas.push(`gratis ve ${gratis} líneas de cuotas`);
console.log(`cuotas a la vista: dueño ${conPro}, gratis ${gratis}`);
await navegador.close();
servidor.kill();
console.log(problemas.length ? problemas.join("\n") : "todo cargó con datos reales");
