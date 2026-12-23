import { expect, test } from "@playwright/test";
import { CLAVE, SESION, SESION_GRATIS } from "./entorno";

for (const [usuario, archivo] of [["angel", SESION], ["gratis", SESION_GRATIS]] as const) {
  test(`entrar como ${usuario}`, async ({ page }) => {
    await page.goto("/picks");
    await expect(page).toHaveURL("/ingresar");
    await page.getByLabel("Usuario").fill(usuario);
    await page.getByLabel("Contraseña").fill(CLAVE);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByText("Datos de ejemplo.")).toBeVisible();
    await page.context().storageState({ path: archivo });
  });
}
