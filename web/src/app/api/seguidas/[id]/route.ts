import { dejarDeSeguir } from "@/lib/datos";
import { esquemaId } from "@/lib/esquemas";
import { mismoOrigen, responder, responderFalla } from "@/lib/solicitud";

export async function DELETE(solicitud: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!mismoOrigen(solicitud.headers)) return responderFalla("invalido", "Origen no permitido.", 403);
  const id = esquemaId.safeParse((await params).id);
  if (!id.success) return responderFalla("no_encontrado");
  return responder(() => dejarDeSeguir(id.data));
}
