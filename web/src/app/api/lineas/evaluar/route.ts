import { evaluarLineas } from "@/lib/datos";
import { esquemaLineas } from "@/lib/esquemas";
import { reenviar } from "@/lib/solicitud";

// 8000 caracteres pueden ocupar más al escaparse en JSON.
const TAMANO_TEXTO = 32 * 1024;

export const POST = (solicitud: Request) => reenviar(solicitud, esquemaLineas, evaluarLineas, TAMANO_TEXTO);
