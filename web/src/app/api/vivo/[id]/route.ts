import { obtenerPartidoVivo } from "@/lib/datos";
import { esquemaId } from "@/lib/esquemas";
import { responder, responderFalla } from "@/lib/solicitud";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = esquemaId.safeParse((await params).id);
  if (!id.success) return responderFalla("no_encontrado");
  return responder(() => obtenerPartidoVivo(id.data));
}
