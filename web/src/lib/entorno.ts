import { z } from "zod";

const esLocal = (origen: string) => origen.startsWith("http://localhost");

const esquema = z
  .object({
    APP_URL: z.url({ protocol: /^https?$/ }).transform((valor) => new URL(valor).origin),
    DATOS_DEMO: z.enum(["0", "1", "publica"]).default("0"),
    API_URL: z.string().optional(),
    CLAVE_INTERNA: z.string().optional(),
  })
  .superRefine((valores, contexto) => {
    const fallo = (campo: string, message: string) => contexto.addIssue({ code: "custom", path: [campo], message });
    const local = new URL(valores.APP_URL).hostname === "localhost";
    if (!local && !valores.APP_URL.startsWith("https://")) fallo("APP_URL", "tiene que ser https fuera de localhost");
    if (valores.DATOS_DEMO !== "0") {
      if (!local && valores.DATOS_DEMO !== "publica") fallo("DATOS_DEMO", "los datos de ejemplo solo se permiten en localhost");
      return;
    }
    if (!URL.canParse(valores.API_URL ?? "")) fallo("API_URL", "falta o no es una dirección");
    if ((valores.CLAVE_INTERNA ?? "").length < 16) fallo("CLAVE_INTERNA", "necesita 16 caracteres o más");
  });

export interface Entorno {
  appUrl: string;
  apiUrl: string;
  claveInterna: string;
  datosDemo: boolean;
  /** Datos de ejemplo abiertos a cualquiera: sin login, sin cuentas y sin API detrás. */
  demoPublica: boolean;
  /** Solo en http://localhost: la cookie viaja sin Secure ni prefijo __Host-. */
  local: boolean;
}

export function leerEntorno(variables: Record<string, string | undefined>): Entorno {
  const resultado = esquema.safeParse(variables);
  if (!resultado.success) {
    const detalle = resultado.error.issues.map((falla) => `${falla.path.join(".")}: ${falla.message}`).join("; ");
    throw new Error(`Configuración inválida. ${detalle}`);
  }
  const { data } = resultado;
  return {
    appUrl: data.APP_URL,
    apiUrl: (data.API_URL ?? "").replace(/\/+$/, ""),
    claveInterna: data.CLAVE_INTERNA ?? "",
    datosDemo: data.DATOS_DEMO !== "0",
    demoPublica: data.DATOS_DEMO === "publica",
    local: esLocal(data.APP_URL),
  };
}

let memoria: Entorno | undefined;
export const entorno = () => (memoria ??= leerEntorno(process.env));
