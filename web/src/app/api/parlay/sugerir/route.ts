import { sugerirParlay } from "@/lib/datos";
import { esquemaSugerencia } from "@/lib/esquemas";
import { reenviar } from "@/lib/solicitud";

// Hasta 120 candidatas de su casa.
const TAMANO_CANDIDATAS = 32 * 1024;

export const POST = (solicitud: Request) => reenviar(solicitud, esquemaSugerencia, sugerirParlay, TAMANO_CANDIDATAS);
