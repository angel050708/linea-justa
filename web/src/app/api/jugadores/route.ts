import { buscarJugadores } from "@/lib/datos";
import { esquemaBusqueda } from "@/lib/esquemas";
import { responder, responderFalla } from "@/lib/solicitud";

export async function GET(solicitud: Request) {
  const busqueda = esquemaBusqueda.safeParse(new URL(solicitud.url).searchParams.get("buscar"));
  if (!busqueda.success) return responderFalla("invalido", "Escribe entre 2 y 40 letras.", 400);
  return responder(() => buscarJugadores(busqueda.data));
}
