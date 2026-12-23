import { defineConfig } from "@playwright/test";
import { SESION, servidor } from "./e2e/entorno";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  reporter: [["line"]],
  use: { baseURL: "http://localhost:3000", locale: "es-HN", timezoneId: "America/Tegucigalpa" },
  projects: [
    { name: "entrar", testMatch: /preparar\.ts/ },
    { name: "capturas", testMatch: /capturas\.ts/, dependencies: ["entrar"], use: { storageState: SESION } },
  ],
  webServer: [servidor(3000, { DATOS_DEMO: "1" })],
});
