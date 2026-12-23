import { NextResponse } from "next/server";
import { entrar } from "@/lib/datos";
import { entorno } from "@/lib/entorno";
import { ErrorApi } from "@/lib/errores";
import { abrirSesion } from "@/lib/sesion";
import { mismoOrigen, responderFalla } from "@/lib/solicitud";

const irA = (ruta: string) => NextResponse.redirect(new URL(ruta, entorno().appUrl), 303);
const TAMANO = 2_048;

/** Formulario normal: entrar funciona aunque el navegador todavía no haya cargado nada. */
export async function POST(solicitud: Request) {
  if (!mismoOrigen(solicitud.headers)) return responderFalla("invalido", "Origen no permitido.", 403);
  if (Number(solicitud.headers.get("content-length") ?? Infinity) > TAMANO) return irA("/ingresar?aviso=credenciales");
  const datos = await solicitud.formData();
  const [usuario, clave] = [datos.get("usuario"), datos.get("clave")];
  if (typeof usuario !== "string" || typeof clave !== "string" || !usuario.trim() || !clave) return irA("/ingresar?aviso=credenciales");
  try {
    await abrirSesion(await entrar({ usuario: usuario.trim(), clave }));
  } catch (error) {
    if (!(error instanceof ErrorApi)) throw error;
    return irA(`/ingresar?aviso=${error.falla === "saturado" ? "espera" : error.falla === "caida" || error.falla === "lenta" ? "caida" : "credenciales"}`);
  }
  return irA("/");
}
