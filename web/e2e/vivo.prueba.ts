import { expect, test } from "@playwright/test";
import type { Boleta, PartidoVivoDetalle, Seguidas, Vivo } from "../src/lib/contrato";
import { jugadaDe } from "./acciones";

test("el marcador en vivo se actualiza solo", async ({ page }) => {
  await page.clock.install();
  await page.route("**/api/vivo?*", async (ruta) => {
    const vivo = (await (await ruta.fetch()).json()) as Vivo;
    const partido = vivo.partidos.find((uno) => uno.estado === "en_vivo")!;
    partido.marcador = { local: 99, visita: 98 };
    partido.reloj = "5:12";
    await ruta.fulfill({ json: vivo });
  });
  await page.goto("/");
  const franja = page.getByRole("region", { name: "Partidos" });
  await expect(franja.getByText("2.º 6:00")).toBeVisible();
  await expect(franja.getByText("Medio tiempo")).toBeVisible();
  await expect(async () => {
    await page.clock.fastForward(15_000);
    await expect(franja.getByText("2.º 5:12")).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(franja.getByText("Cavaliers 99").first()).toBeAttached();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await franja.getByRole("link", { name: /Knicks.*Cavaliers/ }).click();
  await expect(page.getByRole("heading", { name: "Con cuántos terminan" })).toBeVisible();
});

test("las arriesgadas salen con su historia", async ({ page }) => {
  await page.goto("/picks");
  const grupo = page.locator("section", { has: page.getByRole("heading", { name: "Arriesgadas" }) });
  await expect(grupo.getByText("De cada 100 jugadas que pagaban entre 4 y 6 salieron 18")).toBeVisible();
  await expect(grupo.getByText(/^Sale \d+ de 100$/).first()).toBeVisible();
  await grupo.locator("li > button[aria-expanded]").first().click();
  await expect(grupo.getByText("Apuesta sugerida")).toHaveCount(0);
});

test("tus jugadas avanzan solas mientras se juega", async ({ page }) => {
  const { nombre, pts, pata } = await jugadaDe(page, 9003);
  const creada = await page.request.post("/api/seguidas", { headers: { origin: "http://localhost:3000" }, data: { nombre: null, cuota: null, jugadas: [{ ...pata, cuota: 1.9 }] } });
  const { id } = (await creada.json()) as Boleta;
  await page.clock.install();
  await page.goto("/");
  const suya = page.locator("section", { has: page.getByRole("heading", { name: "Las tuyas" }) }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: nombre }) });
  await expect(suya.getByText("Le faltan 2")).toBeVisible();
  await page.route("**/api/seguidas", async (ruta) => {
    const seguidas = (await (await ruta.fetch()).json()) as Seguidas;
    for (const { jugadas } of seguidas.boletas) for (const jugada of jugadas) if (jugada.jugador?.nombre === nombre) jugada.actual = pts + 2;
    await ruta.fulfill({ json: seguidas });
  });
  await expect(async () => {
    await page.clock.fastForward(15_000);
    await expect(suya.getByText("Ya salió")).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.goto("/partidos/9003");
  await expect(page.getByRole("heading", { name: "Las tuyas aquí" })).toBeVisible();
  await page.request.delete(`/api/seguidas/${id}`, { headers: { origin: "http://localhost:3000" } });
});

test("tocar un precio lo mete en el parlay y lo saca", async ({ page }) => {
  await page.goto("/picks");
  const secciones = page.getByRole("navigation", { name: "Secciones" });
  await page.getByRole("button", { name: /^Agregar al parlay/ }).first().click();
  await expect(secciones.getByRole("link", { name: /Mías 1/ })).toBeVisible();
  await page.getByRole("button", { name: /^Quitar del parlay/ }).first().click();
  await expect(secciones.getByRole("link", { name: "Mías", exact: true })).toBeVisible();
});

test("modo tele llena la pantalla y se cierra", async ({ page }) => {
  await page.goto("/partidos/9003");
  await page.getByRole("button", { name: "Modo tele" }).click();
  const salir = page.getByRole("button", { name: "Salir", exact: true }).last();
  await expect(salir).toHaveAttribute("aria-pressed", "true");
  const franja = page.locator("[data-estado='en_vivo'][data-grande]");
  await expect(async () => {
    const caja = (await franja.boundingBox())!;
    const pantalla = await page.evaluate(() => ({ ancho: innerWidth, alto: innerHeight }));
    expect(Math.round(caja.height)).toBe(pantalla.alto);
    expect(Math.round(caja.width)).toBe(pantalla.ancho);
  }).toPass();
  await salir.click();
  await expect(page.getByRole("button", { name: "Modo tele" })).toBeVisible();
});

test("compartir entrega una imagen", async ({ page }) => {
  for (const ruta of ["/partidos/9003", "/"]) {
    await page.goto(ruta);
    const [descarga] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Compartir" }).first().click()]);
    expect(descarga.suggestedFilename()).toBe("linea-justa.png");
    await descarga.saveAs(`capturas/compartir-${ruta === "/" ? "jugada" : "partido"}.png`);
    await expect(page.getByText("Imagen descargada.")).toBeVisible();
  }
});

test("los picks de partidos empezados muestran cómo van", async ({ page }) => {
  await page.goto("/");
  const seccion = page.locator("section", { has: page.getByRole("heading", { name: "Cómo van las de hoy" }) });
  await expect(seccion.getByRole("status")).toHaveText(/^Salieron \d+, fallaron \d+ de \d+$/);
  await expect(seccion.getByRole("listitem").first().getByText("Esperando el dato")).toHaveCount(0);
  await expect(seccion.getByText(/2\.º cuarto|Medio tiempo/).first()).toBeVisible();
});

test("sin saber quién está en cancha no inventa la banca", async ({ page }) => {
  await page.clock.install();
  await page.route("**/api/vivo/9003", async (ruta) => {
    const vivo = (await (await ruta.fetch()).json()) as PartidoVivoDetalle;
    for (const jugador of vivo.jugadores) jugador.enCancha = null;
    await ruta.fulfill({ json: vivo });
  });
  await page.goto("/partidos/9003");
  await expect(page.getByText("(banca)").first()).toBeVisible();
  await expect(async () => {
    await page.clock.fastForward(15_000);
    await expect(page.getByText("(banca)")).toHaveCount(0, { timeout: 1_000 });
  }).toPass();
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("los parlays propuestos que ya se juegan dicen cómo van", async ({ page }) => {
  await page.goto("/parlays");
  const enJuego = page.getByRole("article").filter({ hasText: /Van? \d de \d\.|ya no sale\.|Salieron todas\./ });
  await expect(enJuego.first()).toBeVisible();
  await expect(enJuego.first().getByRole("button", { name: "Usar como base del mío" })).toHaveCount(0);
  await expect(enJuego.first().getByText(/^(Le faltan? \d+|Puede hacer \d+ más|Una más y se pasa|Ya salió|Se pasó)$/).first()).toBeVisible();
});
