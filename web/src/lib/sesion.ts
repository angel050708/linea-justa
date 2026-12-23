import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Sesion } from "./contrato";
import { entorno } from "./entorno";
import { conFormaDeToken } from "./token";

export const nombreCookie = () => (entorno().local ? "sesion" : "__Host-sesion");
const DIAS = 90;

const opcionesCookie = () => ({
  httpOnly: true,
  secure: !entorno().local,
  sameSite: "lax" as const,
  path: "/",
});

export const tokenSesion = cache(async () => {
  const guardado = (await cookies()).get(nombreCookie())?.value;
  return conFormaDeToken(guardado) ? guardado : null;
});

/** La cookie dura lo máximo que puede durar una sesión; si vence antes, lo dice la API. */
export async function abrirSesion({ token }: Sesion) {
  (await cookies()).set(nombreCookie(), token, { ...opcionesCookie(), maxAge: DIAS * 24 * 60 * 60 });
}

export async function cerrarSesion() {
  (await cookies()).set(nombreCookie(), "", { ...opcionesCookie(), maxAge: 0 });
}
