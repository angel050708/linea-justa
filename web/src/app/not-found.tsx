import Link from "next/link";
import { Aviso } from "@/components/aviso";

export default function NoEncontrado() {
  return (
    <main style={{ padding: "4rem var(--margen)" }}>
      <Aviso titulo="Esta página no existe" accion={<Link className="boton" href="/">Ir a los partidos de hoy</Link>}>
        El partido o el jugador que buscas no está, o el enlace cambió.
      </Aviso>
    </main>
  );
}
