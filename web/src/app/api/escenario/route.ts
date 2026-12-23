import { calcularEscenario } from "@/lib/datos";
import { esquemaEscenario } from "@/lib/esquemas";
import { reenviar } from "@/lib/solicitud";

export const POST = (solicitud: Request) => reenviar(solicitud, esquemaEscenario, calcularEscenario);
