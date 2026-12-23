import { borrarCuenta } from "@/lib/datos";
import { esquemaBorrar } from "@/lib/esquemas";
import { cerrarSesion } from "@/lib/sesion";
import { reenviar } from "@/lib/solicitud";

export const POST = (solicitud: Request) =>
  reenviar(solicitud, esquemaBorrar, async (datos) => {
    await borrarCuenta(datos);
    await cerrarSesion();
    return { ok: true };
  });
