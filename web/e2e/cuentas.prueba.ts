import { expect, test, type Page } from "@playwright/test";
import { CLAVE, SESION_GRATIS } from "./entorno";

const seguirUna = async (page: Page) => {
  await page.goto("/picks");
  await page.getByRole("button", { name: /^Agregar al parlay:/ }).first().click();
  await page.goto("/mias");
  await page.getByRole("button", { name: "Seguir en vivo" }).click();
};

test("seguir una jugada la pasa a Mis jugadas y se puede quitar", async ({ page }) => {
  await seguirUna(page);
  const boleta = page.getByRole("article").first();
  await expect(boleta.getByRole("heading", { name: "Jugada suelta" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tu parlay" }).getByText("Está vacío")).toBeVisible();
  const antes = await page.getByRole("article").count();
  await boleta.getByRole("button", { name: "Dejar de seguir" }).click();
  await expect(page.getByRole("article")).toHaveCount(antes - 1);
});

test("el dueño invita, da Pro y suspende", async ({ page, browser }) => {
  await page.goto("/cuenta");
  await page.getByRole("link", { name: "Administrar personas" }).click();
  const creada = page.waitForResponse("**/api/admin/invitaciones");
  await page.getByRole("button", { name: "Crear invitación" }).click();
  const { codigo } = (await (await creada).json()) as { codigo: string };

  const otra = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await otra.goto(`http://localhost:3000/registrarse?invitacion=${codigo}`);
  await otra.getByLabel("Cómo te llamas").fill("Marta");
  await otra.getByLabel("Usuario").fill("Marta.77");
  await otra.getByLabel(/^Contraseña/).fill("Balon-Naranja-77");
  await otra.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(otra).toHaveURL(/registrarse/); // Falta decir que es mayor de edad.
  await otra.getByLabel("Tengo 18 años o más").check();
  await otra.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(otra).toHaveURL("http://localhost:3000/");
  await otra.goto("http://localhost:3000/cuenta");
  await expect(otra.getByRole("heading", { name: "Tienes el plan gratis" })).toBeVisible();
  await otra.goto("http://localhost:3000/administracion");
  await expect(otra.getByRole("heading", { name: "Esta página no existe" })).toBeVisible();
  await expect(otra.getByText("Dar Pro")).toHaveCount(0);
  expect((await otra.request.post("http://localhost:3000/api/admin/pro", { headers: { origin: "http://localhost:3000" }, data: { usuarioId: 3, dias: 30, referencia: null } })).status()).toBe(403);

  await page.goto("/administracion?buscar=marta");
  await page.getByRole("button", { name: "Dar Pro" }).click();
  await expect(page.getByText("Marta ya tiene Pro.")).toBeVisible();
  await otra.goto("http://localhost:3000/cuenta");
  await expect(otra.getByRole("heading", { name: "Tienes Pro" })).toBeVisible();
  await page.getByRole("button", { name: "Suspender" }).click();
  await expect(page.getByText("Marta ya no puede entrar.")).toBeVisible();
  await otra.goto("http://localhost:3000/");
  await expect(otra).toHaveURL(/ingresar/);
  await otra.context().close();
});

test.describe("plan gratis", () => {
  test.use({ storageState: SESION_GRATIS });
  test.describe.configure({ mode: "serial" });

  test("ve pocas jugadas y cuántas faltan, sin que viajen al navegador", async ({ page }) => {
    const respuesta = await page.goto("/picks");
    await expect(page.getByText(/^\d+ más con valor en Pro$/)).toBeVisible();
    expect(await page.locator("li > button[aria-expanded]").count()).toBe(4);
    const texto = await respuesta!.text();
    expect(texto.match(/Agregar al parlay|"probFinal"/g)!.length).toBeLessThan(20);
    await page.getByRole("button", { name: "Hoy no" }).first().click();
    await expect(page.getByText(/ en Pro$/)).toHaveCount(0);
  });

  test("al topar el límite diario dice cómo seguir", async ({ page }) => {
    await page.goto("/cuotas/tu-casa");
    await expect(page.getByText("Te quedan 3 de 3 usos gratis hoy.")).toBeVisible();
    await page.getByRole("button", { name: "Cargar un ejemplo" }).click();
    const revisar = page.getByRole("button", { name: /^Revisar \d+/ });
    for (let i = 2; i >= 0; i -= 1) {
      await revisar.click();
      await expect(page.getByText(`de 3 usos gratis hoy.`)).toContainText(String(i));
    }
    await revisar.click();
    await expect(page.getByRole("alert").getByText("Se acabaron los usos gratis de hoy.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver qué cambia con Pro" })).toBeVisible();
  });

  test("sigue hasta tres a la vez", async ({ page }) => {
    for (let i = 0; i < 3; i += 1) {
      await seguirUna(page);
      await expect(page.getByRole("article")).toHaveCount(i + 1);
    }
    await seguirUna(page);
    await expect(page.getByRole("alert").getByText("hasta 3 jugadas a la vez")).toBeVisible();
  });

  test("cambiar la contraseña pide la de ahora", async ({ page }) => {
    await page.goto("/cuenta");
    await page.getByText("Cambiar la contraseña").click();
    await page.getByLabel("La de ahora").fill("mala");
    await page.getByLabel(/^La nueva/).fill("Balon-Naranja-77");
    await page.getByRole("button", { name: "Cambiarla" }).click();
    await expect(page.getByText("La contraseña actual no es correcta.")).toBeVisible();
    await page.getByLabel("La de ahora").fill(CLAVE);
    await page.getByRole("button", { name: "Cambiarla" }).click();
    await expect(page.getByText("Listo.")).toBeVisible();
  });
});
