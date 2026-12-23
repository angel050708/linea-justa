import type { Metadata } from "next";
import Link from "next/link";
import { Marca } from "@/components/marca";
import { Registro } from "@/components/registro";
import { obtenerModoRegistro } from "@/lib/datos";
import type { Parametros } from "@/lib/pagina";
import estilos from "../ingresar/ingresar.module.css";

export const metadata: Metadata = { title: "Crear cuenta" };

export default async function Registrarse({ searchParams }: { searchParams: Parametros }) {
  const { invitacion } = await searchParams;
  const modo = await obtenerModoRegistro().then((uno) => uno.modo, () => "cerrado" as const);
  return (
    <main className={estilos.entrada}>
      <div className={estilos.piso}>
        <Marca />
        <p>Entiende el partido antes de apostar.</p>
      </div>
      {modo === "cerrado"
        ? <div className={estilos.formulario}><h1>Registro cerrado</h1><p>Por ahora no se están creando cuentas nuevas.</p><Link className="boton" href="/ingresar">Ir a entrar</Link></div>
        : <Registro conInvitacion={modo === "invitacion"} invitacion={typeof invitacion === "string" ? invitacion.slice(0, 40) : ""} />}
    </main>
  );
}
