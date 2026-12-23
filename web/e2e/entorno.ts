export const CLAVE = "solo-para-pruebas";
export const SESION = "test-results/sesion.json";
export const SESION_GRATIS = "test-results/gratis.json";

/** Levanta la versión de producción ya compilada (`pnpm build` antes). */
export const servidor = (puerto: number, variables: Record<string, string>) => ({
  command: `mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/ && node .next/standalone/server.js`,
  url: `http://localhost:${puerto}/api/salud`,
  env: { PORT: String(puerto), HOSTNAME: "127.0.0.1", APP_URL: `http://localhost:${puerto}`, ...variables },
  stdout: "ignore" as const,
  stderr: "pipe" as const,
});
