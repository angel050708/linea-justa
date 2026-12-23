import { expect, test } from "@playwright/test";
import { jugadaDe } from "./acciones";

test.use({ baseURL: "http://localhost:3002", storageState: { cookies: [], origins: [] } });

test("la demo abre sin login y dice que los datos son inventados", async ({ page }) => {
  for (const ruta of ["/", "/picks", "/parlays", "/cuotas", "/jugadores", "/rendimiento", "/partidos/9003", "/mias"]) {
    expect((await page.goto(ruta))?.status(), ruta).toBe(200);
    await expect(page).toHaveURL(ruta);
    await expect(page.getByText("Datos de ejemplo.")).toBeVisible();
  }
  await page.goto("/cuenta");
  await expect(page.getByRole("heading", { name: "Estás en la demo" })).toBeVisible();
});

test("en la demo no hay cuentas ni administración", async ({ page }) => {
  for (const ruta of ["/ingresar", "/registrarse", "/administracion"]) {
    await page.goto(ruta);
    await expect(page).toHaveURL("/");
  }
  const cabeceras = { origin: "http://localhost:3002" };
  for (const ruta of ["/api/sesion", "/api/cuentas/registrar", "/api/cuentas/clave", "/api/cuentas/borrar", "/api/admin/invitaciones", "/api/admin/pro"]) {
    expect((await page.request.post(ruta, { headers: cabeceras, data: {} })).status(), ruta).toBe(404);
  }
});

test("cada visita ve solo lo suyo", async ({ page, browser }) => {
  await page.goto("/");
  const { nombre, pata } = await jugadaDe(page, 9003);
  const seguida = await page.request.post("/api/seguidas", { headers: { origin: "http://localhost:3002" }, data: { nombre: null, cuota: null, jugadas: [{ ...pata, cuota: 1.9 }] } });
  expect(seguida.ok()).toBe(true);
  await page.goto("/mias");
  await expect(page.getByRole("heading", { name: nombre })).toBeVisible();
  const otra = await (await browser.newContext({ baseURL: "http://localhost:3002", storageState: { cookies: [], origins: [] } })).newPage();
  await otra.goto("/mias");
  await expect(otra.getByRole("link", { name: "Ver las jugadas de hoy" })).toBeVisible();
  await otra.context().close();
});
