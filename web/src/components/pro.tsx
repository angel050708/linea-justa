"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { UsoDiario } from "@/lib/contrato";
import type { Falla } from "@/lib/errores";
import { plural } from "@/lib/formato";
import { ErrorEnvio } from "./enviar";
import estilos from "./pro.module.css";

const LLAVE = "linea-justa:sin-invitacion";
const oyentes = new Set<() => void>();
const suscribir = (avisar: () => void) => {
  oyentes.add(avisar);
  return () => oyentes.delete(avisar);
};
const hoy = () => new Date().toDateString();

/** Lo que hay en Pro se dice con una cantidad. Quien la cierra no la vuelve a ver ese día. */
export function MasEnPro({ cantidad, que }: { cantidad: number; que: string }) {
  const cerrada = useSyncExternalStore(suscribir, () => localStorage.getItem(LLAVE) === hoy(), () => false);
  if (!cantidad || cerrada) return null;
  const cerrar = () => {
    localStorage.setItem(LLAVE, hoy());
    oyentes.forEach((avisar) => avisar());
  };
  return (
    <div className={estilos.mas}>
      <p>{cantidad} más {que} en Pro</p>
      <div className={estilos.acciones}><Link className="boton" data-suave href="/cuenta">Ver Pro</Link><button type="button" className={estilos.cerrar} onClick={cerrar}>Hoy no</button></div>
    </div>
  );
}

export interface Fallo {
  codigo: Falla | null;
  mensaje: string;
}
export const aFallo = (error: unknown, respaldo: string): Fallo => ({ codigo: error instanceof ErrorEnvio ? error.codigo : null, mensaje: error instanceof Error ? error.message : respaldo });

/** El error, y si es un límite del plan, cómo seguir gratis y qué cambia con Pro. */
export function AvisoFallo({ fallo, titulo }: { fallo: Fallo; titulo: string }) {
  if (fallo.codigo !== "limite_diario" && fallo.codigo !== "requiere_pro") return <p role="alert"><b>{titulo}</b> {fallo.mensaje}</p>;
  return (
    <div role="alert" className={estilos.tope}>
      <h3>{fallo.mensaje}</h3>
      <p>{fallo.codigo === "limite_diario" ? "A medianoche se renuevan. Con Pro no hay límite." : "Cuando termine una puedes seguir otra. Con Pro sigues las que quieras."}</p>
      <Link className="boton" href="/cuenta">Ver qué cambia con Pro</Link>
    </div>
  );
}

export function Quedan({ uso }: { uso: UsoDiario | null }) {
  if (uso?.limite == null) return null;
  const quedan = Math.max(0, uso.limite - uso.usados);
  return <p className="nota">Te {quedan === 1 ? "queda" : "quedan"} {quedan} de {plural(uso.limite, "uso gratis", "usos gratis")} hoy.</p>;
}
