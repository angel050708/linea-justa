import { expect, test } from "@playwright/test";
import { CLAVE } from "./entorno";

test.describe("sin sesión", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("todo pide entrar menos la salud", async ({ request }) => {
    for (const ruta of ["/", "/partidos/9001", "/picks", "/parlays", "/jugadores", "/defensas", "/rendimiento", "/mias", "/cuenta", "/administracion"]) {
      const respuesta = await request.get(ruta, { maxRedirects: 0 });
      expect(respuesta.status(), ruta).toBe(303);
    }
    const origen = { origin: "http://localhost:3000" };
    expect((await request.get("/api/jugadores?buscar=te")).status()).toBe(401);
    expect((await request.post("/api/escenario", { headers: origen, data: {} })).status()).toBe(401);
    expect((await request.post("/api/parlay/evaluar", { headers: origen, data: {} })).status()).toBe(401);
    for (const ruta of ["/api/seguidas", "/api/cuentas/clave", "/api/cuentas/borrar", "/api/admin/pro", "/api/admin/suspender", "/api/admin/invitaciones"]) expect((await request.post(ruta, { headers: origen, data: {} })).status(), ruta).toBe(401);
    const salud = await request.get("/api/salud");
    expect(await salud.json()).toEqual({ ok: true });
  });

  test("una clave mala avisa y no dice si la cuenta existe", async ({ page }) => {
    for (const usuario of ["angel", "nadie"]) {
      await page.goto("/ingresar");
      await page.getByLabel("Usuario").fill(usuario);
      await page.getByLabel("Contraseña").fill("otra");
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page.getByText("Ese usuario o esa contraseña no son.")).toBeVisible();
    }
  });

  test("una cookie inventada no abre nada ni deja dando vueltas", async ({ page, context }) => {
    await context.addCookies([{ name: "sesion", value: "x".repeat(43), url: "http://localhost:3000" }]);
    await page.goto("/picks");
    await expect(page).toHaveURL("/ingresar");
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
    expect((await page.request.get("/api/seguidas")).status()).toBe(401);
  });
});

test("cabeceras de seguridad y rechazo de otro origen", async ({ page }) => {
  const respuesta = await page.goto("/");
  const cabeceras = respuesta!.headers();
  expect(cabeceras["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
  expect(cabeceras["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(cabeceras["x-content-type-options"]).toBe("nosniff");
  expect(cabeceras["x-robots-tag"]).toContain("noindex");
  const ajeno = { origin: "https://otro.example" };
  expect((await page.request.post("/api/sesion/cerrar", { headers: ajeno })).status()).toBe(403);
  expect((await page.request.post("/api/escenario", { headers: ajeno, data: { partidoId: 9001, fuera: [], juegan: [] } })).status()).toBe(403);
  const cuerpoMalo = await page.request.post("/api/parlay/evaluar", { headers: { origin: "http://localhost:3000" }, data: { patas: [], cuota: 2 } });
  expect(cuerpoMalo.status()).toBe(400);
});

test("salir cierra la sesión", async ({ browser }) => {
  const contexto = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await contexto.newPage();
  await page.goto("http://localhost:3000/ingresar");
  await page.getByLabel("Usuario").fill("pro");
  await page.getByLabel("Contraseña").fill(CLAVE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.goto("http://localhost:3000/cuenta");
  const [cookie] = await contexto.cookies();
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page).toHaveURL(/ingresar/);
  // La sesión muere en el servidor, no solo en este navegador.
  await contexto.addCookies([cookie!]);
  await page.goto("http://localhost:3000/picks");
  await expect(page).toHaveURL(/ingresar/);
  await contexto.close();
});

test("si la API no responde, lo explica", async ({ page }) => {
  await page.goto("http://localhost:3001/");
  await expect(page.getByRole("heading", { name: "No se pudo cargar la jornada" })).toBeVisible();
});
