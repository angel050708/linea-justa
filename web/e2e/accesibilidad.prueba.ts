import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { armarPorPago, revisarEjemplo } from "./acciones";
import { RUTAS } from "./rutas";

for (const tema of ["light", "dark"] as const) {
  test(`sin fallas de axe ni desbordes, tema ${tema}`, async ({ page }) => {
    test.setTimeout(90_000);
    const errores: string[] = [];
    page.on("console", (mensaje) => mensaje.type() === "error" && errores.push(mensaje.text()));
    page.on("pageerror", (error) => errores.push(error.message));
    await page.emulateMedia({ colorScheme: tema, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const { ruta, abrir } of RUTAS) {
      await page.goto(ruta);
      if (abrir) await page.locator("li > button[aria-expanded]").first().click();
      if (ruta === "/cuotas/tu-casa") await revisarEjemplo(page);
      if (ruta === "/parlays") await armarPorPago(page);
      // Al gastar un uso la página se vuelve a pedir, y por un instante se queda sin título.
      await page.waitForLoadState("networkidle");
      await expect(page).toHaveTitle(/./);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const resumen = violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map((nodo) => `${nodo.html.slice(0, 140)} ${nodo.any[0]?.message ?? ""}`).join(" | ")}`);
      expect.soft(resumen, ruta).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${ruta} no se desborda`).toBeLessThanOrEqual(0);
    }
    expect(errores).toEqual([]);
  });
}
