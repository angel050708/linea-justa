import type { Page } from "@playwright/test";
import type { PartidoVivoDetalle } from "../src/lib/contrato";

export async function revisarEjemplo(page: Page) {
  const ejemplo = page.getByRole("button", { name: "Cargar un ejemplo" });
  if (await ejemplo.isVisible()) await ejemplo.click();
  const texto = page.getByLabel("Jugadas y precios");
  await texto.fill(`${await texto.inputValue()}\nAlguien más de 3.5 rebotes 1.90`);
  await page.getByRole("button", { name: /^Revisar \d+ jugadas/ }).click();
  await page.getByRole("heading", { name: "Armar parlay con estas" }).waitFor();
}

export async function armarPorPago(page: Page) {
  const armar = page.getByRole("region", { name: "Quiero uno que pague…" });
  await armar.getByRole("button", { name: "5", exact: true }).click();
  await armar.getByRole("button", { name: "Armarlo" }).click();
  await armar.getByRole("button", { name: "Pasar a tu parlay" }).first().waitFor();
}

/** Una jugada de un partido en vivo a la que le faltan 2 puntos. */
export async function jugadaDe(page: Page, partidoId: number) {
  const vivo = (await (await page.request.get(`/api/vivo/${partidoId}`)).json()) as PartidoVivoDetalle;
  const { jugador, pts } = vivo.jugadores[0]!;
  return { nombre: jugador.nombre, pts, pata: { partidoId, jugadorId: jugador.id, mercado: "pts", lado: "mas", linea: pts + 1.5 } };
}
