import { expect, test } from "@playwright/test";

test("los filtros de cuotas viven en la dirección", async ({ page }) => {
  await page.goto("/cuotas");
  await expect(page.getByText("Vale la pena").first()).toBeVisible();
  await page.getByRole("navigation", { name: "Cuánto paga" }).getByRole("link", { name: "2 a 3" }).click();
  await expect(page).toHaveURL(/cuota=2-3/);
  await page.getByLabel("Casa").selectOption({ label: "Kalshi" });
  await expect(page).toHaveURL(/cuota=2-3.*casa=kalshi/);
  await page.locator("li > button[aria-expanded]").first().click();
  await expect(page.getByRole("table", { name: "Lo que paga cada casa" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Línea de la jugada" })).toBeVisible();
});

test("cuando nadie paga de más, lo explica y manda a tu casa", async ({ page }) => {
  await page.goto("/cuotas?mercado=tov");
  await expect(page.getByRole("heading", { name: "Nada con esos filtros" })).toBeVisible();
  await page.goto("/cuotas?ventaja=10&pagina=9");
  await expect(page.getByRole("heading", { name: "Ahora mismo el mercado está bien puesto" })).toBeVisible();
  await page.getByRole("link", { name: "Revisar los precios de tu casa" }).click();
  await expect(page).toHaveURL("/cuotas/tu-casa");
});

test("pegar precios, ver veredictos y armar un parlay con ellos", async ({ page }) => {
  await page.goto("/cuotas/tu-casa");
  await page.getByRole("button", { name: "Cargar un ejemplo" }).click();
  const texto = page.getByLabel("Jugadas y precios");
  await texto.fill(`${await texto.inputValue()}\nAlguien más de 3.5 rebotes 1.90`);
  await page.getByRole("button", { name: /^Revisar \d+ jugadas/ }).click();
  await expect(page.getByRole("heading", { name: /la pena/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 renglón que no entendí" })).toBeVisible();

  const armar = page.getByRole("region", { name: "Armar parlay con estas" });
  await armar.getByRole("button", { name: "5", exact: true }).click();
  await armar.getByRole("button", { name: "Armarlo" }).click();
  await armar.getByRole("button", { name: "Pasar a tu parlay" }).first().click();
  await expect(page).toHaveURL(/\/parlays/);
  await expect(page.getByRole("region", { name: "Tu parlay" }).getByRole("listitem").first()).toBeVisible();

  await page.goto("/cuotas/tu-casa");
  await expect(texto).toHaveValue(/Alguien más de 3.5/);
  await page.getByRole("button", { name: "Borrar el texto" }).click();
  await page.reload();
  await expect(texto).toHaveValue("");
});

test("quiero un parlay que pague 5", async ({ page }) => {
  await page.goto("/parlays");
  const armar = page.getByRole("region", { name: "Quiero uno que pague…" });
  await armar.getByLabel("Otro pago").fill("0.5");
  await expect(armar.getByRole("button", { name: "Armarlo" })).toBeDisabled();
  await armar.getByRole("button", { name: "5", exact: true }).click();
  await armar.getByLabel("Jugadas, como mucho").selectOption("3");
  await armar.getByRole("button", { name: "Armarlo" }).click();
  await expect(armar.getByText(/^1 de cada \d/).first()).toBeVisible();
  await armar.getByRole("button", { name: "Pasar a tu parlay" }).first().click();
  await expect(page.getByRole("region", { name: "Tu parlay" }).getByRole("listitem").first()).toBeVisible();
});

test("en el teléfono caben las cinco secciones y los filtros se abren", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cuotas");
  await expect(page.getByLabel("Casa")).toBeHidden();
  await page.getByRole("button", { name: "Más filtros" }).click();
  await expect(page.getByLabel("Casa")).toBeVisible();
  const secciones = page.getByRole("navigation", { name: "Secciones" });
  await expect(secciones.getByRole("link")).toHaveCount(5);
  await secciones.getByRole("link", { name: "Explorar" }).click();
  await page.getByRole("navigation", { name: "Vistas" }).getByRole("link", { name: "Defensas" }).click();
  await expect(page).toHaveURL("/defensas");
  await expect(secciones.getByRole("link", { name: "Explorar" })).toHaveAttribute("aria-current", "page");
});

test("los puntos nuevos exigen sesión, origen y límites", async ({ page, playwright }) => {
  const origen = { origin: "http://localhost:3000" };
  const anonimo = await playwright.request.newContext({ baseURL: "http://localhost:3000", storageState: { cookies: [], origins: [] } });
  for (const ruta of ["/api/lineas/evaluar", "/api/parlay/sugerir"]) {
    expect((await anonimo.post(ruta, { headers: origen, data: {} })).status(), ruta).toBe(401);
    expect((await page.request.post(ruta, { headers: { origin: "https://otro.example" }, data: {} })).status(), ruta).toBe(403);
    expect((await page.request.post(ruta, { headers: origen, data: {} })).status(), ruta).toBe(400);
    expect((await page.request.post(ruta, { headers: origen, data: { texto: "a".repeat(40_000) } })).status(), ruta).toBe(413);
  }
  await anonimo.dispose();
});
