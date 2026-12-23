import { entorno } from "@/lib/entorno";

try {
  entorno();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Configuración inválida");
  process.exit(1);
}
