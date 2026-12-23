import { evaluarParlay } from "@/lib/datos";
import { esquemaParlay } from "@/lib/esquemas";
import { reenviar } from "@/lib/solicitud";

export const POST = (solicitud: Request) => reenviar(solicitud, esquemaParlay, evaluarParlay);
