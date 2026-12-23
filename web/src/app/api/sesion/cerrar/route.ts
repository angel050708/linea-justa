import { NextResponse } from "next/server";
import { salir } from "@/lib/datos";
import { entorno } from "@/lib/entorno";
import { cerrarSesion } from "@/lib/sesion";
import { mismoOrigen, responderFalla } from "@/lib/solicitud";

export async function POST(solicitud: Request) {
  if (!mismoOrigen(solicitud.headers)) return responderFalla("invalido", "Origen no permitido.", 403);
  // Si la API no responde, al menos este navegador olvida la sesión.
  await salir().catch(() => undefined);
  await cerrarSesion();
  return NextResponse.redirect(new URL("/ingresar", entorno().appUrl), 303);
}
