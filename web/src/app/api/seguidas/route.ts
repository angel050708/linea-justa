import { obtenerSeguidas, seguir } from "@/lib/datos";
import { esquemaSeguir } from "@/lib/esquemas";
import { reenviar, responder } from "@/lib/solicitud";

export const GET = () => responder(obtenerSeguidas);
export const POST = (solicitud: Request) => reenviar(solicitud, esquemaSeguir, seguir);
