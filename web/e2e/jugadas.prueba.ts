import { expect, test, type Page } from "@playwright/test";
import type { PartidoVivoDetalle } from "../src/lib/contrato";

const linea = (page: Page) => page.getByRole("slider", { name: "Línea de la jugada" }).first();
const valor = async (page: Page) => Number(await linea(page).getAttribute("aria-valuenow"));

async function abrirProp(page: Page) {
  await page.goto("/picks");
  await page.getByLabel("Mercado").selectOption("pts");
  await page.locator("li > button[aria-expanded]").first().click();
  await expect(linea(page)).toBeVisible();
}

test("la línea se mueve con el teclado y todo se recalcula", async ({ page }) => {
  await abrirProp(page);
  const inicial = await valor(page);
  const antes = await linea(page).getAttribute("aria-valuetext");
  await linea(page).focus();
  await page.keyboard.press("ArrowRight");
  expect(await valor(page)).toBe(inicial + 0.5);
  await page.keyboard.press("PageUp");
  expect(await valor(page)).toBe(inicial + 5.5);
  expect(await linea(page).getAttribute("aria-valuetext")).not.toBe(antes);
  const gana = /gana (\d+) de cada 100/.exec((await linea(page).getAttribute("aria-valuetext"))!)![1]!;
  await expect(page.locator("dl > div", { hasText: "Gana" }).getByText(`${gana} de cada 100`)).toBeVisible();
});

test("la línea se arrastra", async ({ page }) => {
  await abrirProp(page);
  const inicial = await valor(page);
  await linea(page).scrollIntoViewIfNeeded();
  const caja = (await linea(page).boundingBox())!;
  const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 15, { steps: 5 });
  await page.mouse.up();
  expect(await valor(page)).toBeGreaterThan(inicial + 1);
});

test("el precio decide si vale la pena", async ({ page }) => {
  await abrirProp(page);
  const precio = page.getByLabel("¿Cuánto paga tu casa?").first();
  await precio.fill("1.05");
  await expect(page.getByText("No vale la pena.").first()).toBeVisible();
  await precio.fill("+400");
  await expect(page.getByText("Vale la pena.", { exact: true }).first()).toBeVisible();
});

test("arma un parlay, lo calcula y lo conserva", async ({ page }) => {
  await page.goto("/picks");
  const filas = page.locator("li > button[aria-expanded]");
  for (const i of [0, 1]) {
    await filas.nth(i).click();
    await page.getByRole("button", { name: "Agregar al parlay", exact: true }).first().click();
  }
  await page.goto("/parlays");
  const armador = page.getByRole("region", { name: "Tu parlay" });
  await expect(armador.getByRole("listitem")).toHaveCount(2);
  await expect(armador.getByText("sale completo")).toBeVisible();
  await armador.getByRole("button", { name: /^Quitar/ }).first().click();
  await page.reload();
  await expect(armador.getByRole("listitem")).toHaveCount(1);
});

test("recalcula el partido si falta un jugador", async ({ page }) => {
  await page.goto("/partidos/9001");
  const casilla = page.getByRole("checkbox").first();
  await casilla.uncheck();
  await page.getByRole("button", { name: "Recalcular" }).click();
  await expect(page.getByRole("table", { name: "El partido", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "fuera" }).first()).toBeVisible();
});

test("busca jugadores y abre su ficha", async ({ page }) => {
  await page.goto("/jugadores");
  await page.getByLabel("Buscar por nombre").fill("okon");
  await page.getByRole("link", { name: /Okonjima/ }).first().click();
  await expect(page.getByRole("heading", { name: /^Pasó de .* de sus últimos 10$/ })).toBeVisible();
});

test("estados vacíos", async ({ page }) => {
  await page.goto("/?fecha=2026-07-15");
  await expect(page.getByRole("heading", { name: "No hay partidos este día" })).toBeVisible();
  await page.goto("/partidos/9101");
  await expect(page.getByRole("heading", { name: "Este partido aún no tiene proyección" })).toBeVisible();
  await page.goto("/partidos/123");
  await expect(page.getByRole("heading", { name: "Esta página no existe" })).toBeVisible();
});

test("la escalera se achica con cada jugada y el precio decide", async ({ page }) => {
  await page.goto("/picks");
  for (let i = 0; i < 3; i += 1) await page.getByRole("button", { name: /^Agregar al parlay:/ }).first().click();
  await page.goto("/parlays");
  const armador = page.getByRole("region", { name: "Tu parlay" });
  await expect(armador.getByText("sale completo")).toBeVisible();
  const quedan = (await armador.getByText(/^(Sale|Quedan) .* de 100$/).allTextContents()).map((texto) => Number(/\d+/.exec(texto)![0]));
  expect(quedan).toHaveLength(3);
  expect(quedan[1]).toBeLessThanOrEqual(quedan[0]!);
  expect(quedan[2]).toBeLessThanOrEqual(quedan[1]!);
  await armador.getByLabel("¿Cuánto te pagan?").fill("1.05");
  await expect(armador.getByText("No vale la pena.")).toBeVisible();
  await armador.getByLabel("¿Cuánto te pagan?").fill("900");
  await expect(armador.getByText("Vale la pena.", { exact: true })).toBeVisible();
  const [descarga] = await Promise.all([page.waitForEvent("download"), armador.getByRole("button", { name: "Compartir" }).click()]);
  await descarga.saveAs("capturas/compartir-parlay.png");
});

test("el jugador que está jugando muestra su noche", async ({ page }) => {
  const vivo = (await (await page.request.get("/api/vivo/9003")).json()) as PartidoVivoDetalle;
  const { jugador, pts } = vivo.jugadores[0]!;
  await page.goto(`/jugadores/${jugador.id}`);
  const portada = page.locator("header", { has: page.getByRole("heading", { level: 1 }) });
  await expect(portada.getByText("Esta noche, 2.º cuarto, 6:00")).toBeVisible();
  await expect(portada.getByText(String(pts), { exact: true }).first()).toBeAttached();
  await page.getByRole("button", { name: "Últimos 30" }).click();
  await expect(page.getByRole("heading", { name: /de sus últimos (1[1-9]|2\d|30)$/ })).toBeVisible();
});
