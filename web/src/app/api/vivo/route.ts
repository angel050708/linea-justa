import { obtenerVivo } from "@/lib/datos";
import { esquemaFecha } from "@/lib/esquemas";
import { responder } from "@/lib/solicitud";

export async function GET(solicitud: Request) {
  const fecha = esquemaFecha.safeParse(new URL(solicitud.url).searchParams.get("fecha"));
  return responder(() => obtenerVivo(fecha.success ? fecha.data : undefined));
}
