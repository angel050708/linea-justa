"use client";

import { MENSAJES, type Falla } from "@/lib/errores";

export class ErrorEnvio extends Error {
  constructor(readonly codigo: Falla, mensaje: string) {
    super(mensaje);
  }
}

/** Llama a una ruta interna de la web. Si la sesión venció, recarga y el proxy manda a entrar. Lanza un Error cuyo mensaje se puede mostrar tal cual. */
export async function enviar<T>(ruta: string, cuerpo?: unknown, senal?: AbortSignal, metodo = cuerpo === undefined ? "GET" : "POST"): Promise<T> {
  const respuesta = await fetch(ruta, {
    method: metodo,
    headers: cuerpo === undefined ? undefined : { "Content-Type": "application/json" },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    signal: senal,
  }).catch((error: unknown) => {
    if (senal?.aborted) throw error;
    throw new Error("No hay conexión. Revisa tu internet y prueba de nuevo.");
  });
  if (respuesta.status === 401) {
    window.location.reload();
    throw new Error(MENSAJES.sin_sesion);
  }
  const datos = (await respuesta.json().catch(() => null)) as (T & { error?: { codigo?: Falla; mensaje?: string } }) | null;
  if (!respuesta.ok || datos === null) throw new ErrorEnvio(datos?.error?.codigo ?? "caida", datos?.error?.mensaje ?? MENSAJES.caida);
  return datos;
}
