import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const ruta = (destino: string) => fileURLToPath(new URL(destino, import.meta.url));

export default defineConfig({
  resolve: { alias: { "@": ruta("./src"), "server-only": ruta("./tests/vacio.ts") } },
  test: { include: ["tests/**/*.prueba.ts"], environment: "node" },
});
