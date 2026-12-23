import { darPro } from "@/lib/datos";
import { esquemaDarPro } from "@/lib/esquemas";
import { reenviar } from "@/lib/solicitud";

// Que sea el dueño lo comprueba la API.
export const POST = (solicitud: Request) => reenviar(solicitud, esquemaDarPro, darPro);
