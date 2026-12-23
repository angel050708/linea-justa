import { registrar } from "@/lib/datos";
import { esquemaRegistro } from "@/lib/esquemas";
import { abrirSesion } from "@/lib/sesion";
import { reenviar } from "@/lib/solicitud";

export const POST = (solicitud: Request) =>
  reenviar(solicitud, esquemaRegistro, async (datos) => {
    await abrirSesion(await registrar({ ...datos, correo: datos.correo || null, invitacion: datos.invitacion || null }));
    return { ok: true };
  });
