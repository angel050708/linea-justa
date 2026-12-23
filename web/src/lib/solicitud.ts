import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { entorno } from "./entorno";
import { ESTADOS, ErrorApi, MENSAJES, type Falla } from "./errores";

const TAMANO_NORMAL = 16 * 1024;

export const mismoOrigen = (cabeceras: Headers) => cabeceras.get("origin") === entorno().appUrl;

export function responderFalla(falla: Falla, mensaje = MENSAJES[falla], estado = ESTADOS[falla]) {
  return NextResponse.json({ error: { codigo: falla, mensaje } }, { status: estado });
}

/** Revisa origen, tamaño y forma del cuerpo antes de tocar la API. */
export async function reenviar<E extends z.ZodType, T>(solicitud: Request, esquema: E, accion: (cuerpo: z.output<E>) => Promise<T>, tamanoMaximo = TAMANO_NORMAL) {
  if (!mismoOrigen(solicitud.headers)) return responderFalla("invalido", "Origen no permitido.", 403);
  if (Number(solicitud.headers.get("content-length") ?? 0) > tamanoMaximo * 2) return responderFalla("invalido", "La solicitud es demasiado grande.", 413);
  const texto = await solicitud.text();
  if (texto.length > tamanoMaximo) return responderFalla("invalido", "La solicitud es demasiado grande.", 413);
  const cuerpo = esquema.safeParse(leerJson(texto));
  if (!cuerpo.success) return responderFalla("invalido", "Los datos enviados no son válidos.", 400);
  return responder(() => accion(cuerpo.data));
}

export async function responder<T>(accion: () => Promise<T>) {
  try {
    return NextResponse.json(await accion(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ErrorApi) return responderFalla(error.falla, error.message);
    console.error(error);
    return responderFalla("caida");
  }
}

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}
