import { defineConfig } from "@playwright/test";
import { CLAVE, SESION, servidor } from "./e2e/entorno";

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  fullyParallel: true,
  workers: 2,
  timeout: 20_000,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3000", locale: "es-HN", timezoneId: "America/Tegucigalpa" },
  projects: [
    { name: "entrar", testMatch: /preparar\.ts/ },
    { name: "pantallas", testMatch: /.*\.prueba\.ts/, dependencies: ["entrar"], use: { storageState: SESION } },
  ],
  webServer: [
    servidor(3000, { DATOS_DEMO: "1" }),
    servidor(3002, { DATOS_DEMO: "publica" }),
    servidor(3001, { API_URL: "http://127.0.0.1:9/v1", CLAVE_INTERNA: `${CLAVE}-interna-de-prueba` }),
  ],
});
