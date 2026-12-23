import type { ReactNode } from "react";
import { MENSAJES, type Falla } from "@/lib/errores";
import estilos from "./aviso.module.css";

export function Aviso({ titulo, children, accion }: { titulo: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <section className={estilos.aviso}>
      <h2>{titulo}</h2>
      <p>{children}</p>
      {accion}
    </section>
  );
}

const QUE_HACER: Partial<Record<Falla, string>> = {
  caida: "La web funciona, pero no llega al servicio que calcula. Revisa que el contenedor de la API esté encendido y vuelve a cargar.",
  lenta: "Puede estar entrenando o descargando datos. Vuelve a cargar en un minuto.",
  saturado: "Espera un minuto antes de volver a cargar.",
};

export function FallaApi({ falla, que = "esta información" }: { falla: Falla; que?: string }) {
  return (
    <Aviso titulo={`No se pudo cargar ${que}`}>
      {MENSAJES[falla]} {QUE_HACER[falla] ?? "Vuelve a cargar la página."}
    </Aviso>
  );
}
