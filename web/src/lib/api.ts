import "server-only";
import { headers } from "next/headers";
import { entorno } from "./entorno";
import { ErrorApi, type Falla } from "./errores";
import { ipDe } from "./ip";
import { tokenSesion } from "./sesion";

interface Opciones {
  parametros?: Record<string, string | undefined>;
  cuerpo?: unknown;
  esperaMs?: number;
  metodo?: "GET" | "POST" | "DELETE";
  /** Entrar y registrarse: lo único que se pide sin sesión. */
  publica?: boolean;
}

const FALLA_POR_ESTADO: Record<number, Falla> = { 400: "invalido", 401: "sin_sesion", 402: "requiere_pro", 403: "prohibido", 404: "no_encontrado", 422: "invalido", 429: "saturado" };
const FALLA_POR_CODIGO: Record<string, Falla> = { limite_diario: "limite_diario", credenciales_invalidas: "credenciales", demasiados_intentos: "saturado" };
const CON_MENSAJE: ReadonlySet<Falla> = new Set(["invalido", "requiere_pro", "limite_diario", "saturado", "prohibido"]);

/** Única salida hacia la API. Quién es la persona y qué puede ver lo decide la API con su token, nunca la web. */
export async function pedir<T>(ruta: string, { parametros = {}, cuerpo, esperaMs = 8_000, metodo = cuerpo === undefined ? "GET" : "POST", publica = false }: Opciones = {}): Promise<T> {
  const token = await tokenSesion();
  if (!token && !publica) throw new ErrorApi("sin_sesion");
  const consulta = new URLSearchParams(Object.entries(parametros).filter((par): par is [string, string] => par[1] !== undefined));

  if (entorno().datosDemo) {
    const { responderDemo } = await import("./demo");
    return responderDemo(ruta, consulta, cuerpo, metodo, publica ? null : token) as T;
  }

  const cabeceras = { "X-Clave-Interna": entorno().claveInterna, "X-Ip": ipDe(await headers()), "Content-Type": "application/json", ...(token && !publica && { "X-Sesion": token }) };
  const respuesta = await llamar(`${entorno().apiUrl}${ruta}${consulta.size ? `?${consulta}` : ""}`, {
    method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: AbortSignal.timeout(esperaMs),
  });
  if (!respuesta.ok) throw await traducirError(ruta, respuesta);
  try {
    return (await respuesta.json()) as T;
  } catch {
    throw new ErrorApi("caida");
  }
}

async function llamar(url: string, opciones: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...opciones, cache: "no-store", redirect: "error" });
  } catch (error) {
    throw new ErrorApi(error instanceof Error && error.name === "TimeoutError" ? "lenta" : "caida");
  }
}

async function traducirError(ruta: string, respuesta: Response): Promise<ErrorApi> {
  const { codigo, mensaje } = leerError(await respuesta.json().catch(() => null));
  const falla = FALLA_POR_CODIGO[codigo ?? ""] ?? FALLA_POR_ESTADO[respuesta.status] ?? "caida";
  if (falla === "caida") console.error(`La API respondió ${respuesta.status} en ${ruta.replace(/\d+/g, "#")}`);
  return new ErrorApi(falla, CON_MENSAJE.has(falla) ? mensaje : undefined);
}

function leerError(datos: unknown): { codigo?: string; mensaje?: string } {
  const error = typeof datos === "object" && datos !== null && "error" in datos ? (datos.error as Record<string, unknown> | null) : null;
  const texto = (clave: string) => (typeof error?.[clave] === "string" ? (error[clave] as string).slice(0, 200) : undefined);
  return { codigo: texto("codigo"), mensaje: texto("mensaje") };
}
