"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import estilos from "@/app/ingresar/ingresar.module.css";
import { enviar } from "./enviar";

export function Registro({ conInvitacion, invitacion }: { conInvitacion: boolean; invitacion: string }) {
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const navegador = useRouter();
  async function crear(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const texto = (campo: string) => String(datos.get(campo) ?? "").trim();
    setEnviando(true);
    setError(null);
    try {
      await enviar("/api/cuentas/registrar", { usuario: texto("usuario").toLowerCase(), nombre: texto("nombre"), correo: texto("correo") || null, clave: String(datos.get("clave") ?? ""), invitacion: texto("invitacion") || null, mayorDeEdad: true });
      navegador.replace("/");
      navegador.refresh();
    } catch (falla) {
      setError(falla instanceof Error ? falla.message : "No se pudo crear la cuenta.");
      setEnviando(false);
    }
  }
  return (
    <form className={estilos.formulario} onSubmit={crear}>
      <h1>Crea tu cuenta</h1>
      {conInvitacion && <label className="etiqueta">Código de invitación<input className="campo" name="invitacion" defaultValue={invitacion} required maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>}
      <label className="etiqueta">Cómo te llamas<input className="campo" name="nombre" required maxLength={60} autoComplete="given-name" /></label>
      <label className="etiqueta">Usuario<input className="campo" name="usuario" required minLength={3} maxLength={30} pattern="[a-zA-Z0-9_.]{3,30}" title="Entre 3 y 30 letras sin tilde, números, punto o guion bajo" autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
      <label className="etiqueta">Correo (opcional)<input className="campo" type="email" name="correo" maxLength={254} autoComplete="email" /></label>
      <label className="etiqueta">Contraseña, 10 caracteres o más<input className="campo" type="password" name="clave" required minLength={10} maxLength={128} autoComplete="new-password" /></label>
      <label className={estilos.casilla}><input type="checkbox" name="mayor" required /> Tengo 18 años o más</label>
      {error && <p role="alert" className={estilos.aviso}>{error}</p>}
      <button className="boton" type="submit" disabled={enviando}>{enviando ? "Creando…" : "Crear cuenta"}</button>
      <p className="nota">Guarda tu contraseña: todavía no se puede recuperar por correo. ¿Ya tienes cuenta? <Link className="enlace" href="/ingresar">Entra</Link></p>
    </form>
  );
}
