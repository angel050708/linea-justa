import { test, type Page } from "@playwright/test";
import { armarPorPago, jugadaDe, revisarEjemplo } from "./acciones";
import { RUTAS } from "./rutas";

const TAMANOS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const TEMAS = [["claro", "light"], ["oscuro", "dark"]] as const;

async function armarParlay(page: Page) {
  await page.goto("/picks");
  for (const i of [0, 1, 2]) {
    await page.locator("li > button[aria-expanded]").nth(i).click();
    await page.getByRole("button", { name: "Agregar al parlay", exact: true }).first().click();
  }
  await page.goto("/parlays");
  await page.getByRole("region", { name: "Tu parlay" }).getByText("sale completo").waitFor();
  await armarPorPago(page);
}

for (const tamano of TAMANOS) {
  for (const [tema, colorScheme] of TEMAS) {
    test(`capturas ${tamano.width} ${tema}`, async ({ page, browser }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.setViewportSize(tamano);
      const foto = async (nombre: string, de = page) => {
        await de.getByRole("heading", { level: 1 }).waitFor({ state: "attached" });
        await de.evaluate(() => scrollTo(0, 0));
        await de.screenshot({ path: `capturas/${nombre}-${tamano.width}-${tema}.png`, fullPage: true });
      };
      for (const { nombre, ruta, abrir } of RUTAS) {
        if (nombre === "parlays") await armarParlay(page);
        else await page.goto(ruta);
        if (nombre === "partido") {
          await page.getByRole("checkbox").first().uncheck();
          await page.getByRole("button", { name: "Recalcular" }).click();
          await page.getByRole("table", { name: "El partido", exact: true }).waitFor();
        }
        if (nombre === "tu-casa") await revisarEjemplo(page);
        if (abrir) await page.locator("li > button[aria-expanded]").first().click();
        await foto(nombre);
        if (["hoy", "vivo", "partido", "picks", "parlays", "jugador"].includes(nombre)) await page.screenshot({ path: `capturas/${nombre}-pantalla-${tamano.width}-${tema}.png` });
      }
      const { pata } = await jugadaDe(page, 9003);
      await page.request.post("/api/seguidas", { headers: { origin: "http://localhost:3000" }, data: { nombre: null, cuota: null, jugadas: [{ ...pata, cuota: 1.9 }] } });
      await page.goto("/mias");
      await foto("mias-con");
      await page.goto("/partidos/9003");
      await page.getByRole("heading", { name: "Las tuyas aquí" }).scrollIntoViewIfNeeded();
      await page.getByText(/^Le faltan/).first().waitFor();
      await page.screenshot({ path: `capturas/tuyas-${tamano.width}-${tema}.png` });
      await page.getByRole("button", { name: "Modo tele" }).click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `capturas/tele-${tamano.width}-${tema}.png` });
      await page.goto("/picks");
      await page.getByRole("navigation", { name: "Cambiar de día" }).getByRole("link").first().click();
      await page.getByText(/quedó en/).first().waitFor();
      await foto("picks-terminados");
      await page.goto("/?fecha=2026-07-15");
      await foto("sin-partidos");
      const anonimo = await browser.newContext({ colorScheme, viewport: tamano, storageState: { cookies: [], origins: [] } });
      const entrada = await anonimo.newPage();
      await entrada.goto("http://localhost:3000/ingresar");
      await foto("ingresar", entrada);
      await entrada.goto("http://localhost:3000/registrarse?invitacion=abc");
      await foto("registrarse", entrada);
      await entrada.goto("http://localhost:3000/ingresar");
      await entrada.getByLabel("Usuario").fill("gratis");
      await entrada.getByLabel("Contraseña").fill("solo-para-pruebas");
      await entrada.getByRole("button", { name: "Entrar" }).click();
      await entrada.waitForURL("http://localhost:3000/");
      for (const [nombre, ruta] of [["gratis-hoy", "/"], ["gratis-picks", "/picks"], ["gratis-cuenta", "/cuenta"]] as const) {
        await entrada.goto(`http://localhost:3000${ruta}`);
        await foto(nombre, entrada);
      }
      await anonimo.close();
    });
  }
}
