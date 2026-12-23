// El servidor compilado no debe arrancar con una configuración insegura o incompleta.
import { spawnSync } from "node:child_process";

const base = {
  PATH: process.env.PATH,
  PORT: "3099",
};
const casos = {
  "sin API": { APP_URL: "https://ejemplo.com" },
  "datos de ejemplo fuera de localhost": { APP_URL: "https://ejemplo.com", DATOS_DEMO: "1" },
};

for (const [nombre, variables] of Object.entries(casos)) {
  const { status, stderr } = spawnSync("node", [".next/standalone/server.js"], { env: { ...base, ...variables }, timeout: 10_000, encoding: "utf8" });
  const correcto = status === 1 && stderr.includes("Configuración inválida");
  console.log(`${correcto ? "ok" : "FALLA"}: no arranca ${nombre}`);
  if (!correcto) {
    console.log(status, stderr);
    process.exitCode = 1;
  }
}
