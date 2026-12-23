import { cambiarClave } from "@/lib/datos";
import { esquemaCambiarClave } from "@/lib/esquemas";
import { abrirSesion } from "@/lib/sesion";
import { reenviar } from "@/lib/solicitud";

/** La API cierra todas las sesiones y devuelve una nueva, que aquí reemplaza a la de este navegador. */
export const POST = (solicitud: Request) =>
  reenviar(solicitud, esquemaCambiarClave, async (datos) => {
    await abrirSesion(await cambiarClave(datos));
    return { ok: true };
  });
