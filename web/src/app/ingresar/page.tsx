import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Marca } from "@/components/marca";
import { obtenerCuenta, obtenerModoRegistro } from "@/lib/datos";
import type { Parametros } from "@/lib/pagina";
import { tokenSesion } from "@/lib/sesion";
import estilos from "./ingresar.module.css";

export const metadata: Metadata = { title: "Entrar" };

const AVISOS: Record<string, string> = {
  credenciales: "Ese usuario o esa contraseña no son. Revísalos y prueba otra vez.",
  espera: "Demasiados intentos. Espera 15 minutos antes de probar de nuevo.",
  caida: "Ahora mismo no se puede entrar. Prueba en un minuto.",
};

export default async function Ingresar({ searchParams }: { searchParams: Parametros }) {
  // Tener cookie no basta: si la sesión ya no sirve, aquí es donde se arregla.
  const dentro = (await tokenSesion()) !== null && (await obtenerCuenta().then(() => true, () => false));
  if (dentro) redirect("/");
  const { aviso } = await searchParams;
  const mensaje = typeof aviso === "string" ? AVISOS[aviso] : undefined;
  const registro = await obtenerModoRegistro().then(({ modo }) => modo !== "cerrado", () => false);
  return (
    <main className={estilos.entrada}>
      <div className={estilos.piso}>
        <Marca />
        <p>El precio desde el que una jugada vale la pena.</p>
      </div>
      <form action="/api/sesion" method="post" className={estilos.formulario}>
        <h1>Entrar</h1>
        <label className="etiqueta">
          Usuario
          <input className="campo" name="usuario" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254} autoFocus aria-invalid={mensaje ? true : undefined} aria-describedby={mensaje ? "aviso" : undefined} />
        </label>
        <label className="etiqueta">
          Contraseña
          <input className="campo" type="password" name="clave" autoComplete="current-password" required maxLength={128} />
        </label>
        {mensaje && <p id="aviso" role="alert" className={estilos.aviso}>{mensaje}</p>}
        <button className="boton" type="submit">Entrar</button>
        {registro && <p>¿Tienes una invitación? <Link className="enlace" href="/registrarse">Crea tu cuenta</Link></p>}
        <p className="nota">Solo para mayores de 18 años.</p>
      </form>
    </main>
  );
}
