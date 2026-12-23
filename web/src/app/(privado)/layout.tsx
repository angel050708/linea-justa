import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Cascaron } from "@/components/cascaron";
import { entorno } from "@/lib/entorno";
import { tokenSesion } from "@/lib/sesion";

export default async function Privado({ children }: { children: ReactNode }) {
  if (!(await tokenSesion())) redirect("/ingresar");
  return <Cascaron demo={entorno().datosDemo} publica={entorno().demoPublica}>{children}</Cascaron>;
}
