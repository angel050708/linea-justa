"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { enviar } from "./enviar";
import estilos from "./ajustes-cuenta.module.css";

export function AjustesCuenta({ esDueno }: { esDueno: boolean }) {
  const [aviso, setAviso] = useState<{ de: "clave" | "borrar"; texto: string; mal?: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const navegador = useRouter();

  async function mandar(evento: FormEvent<HTMLFormElement>, de: "clave" | "borrar") {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = Object.fromEntries(new FormData(formulario));
    setEnviando(true);
    setAviso(null);
    try {
      await enviar(`/api/cuentas/${de}`, datos);
      if (de === "borrar") {
        navegador.replace("/ingresar");
        return navegador.refresh();
      }
      formulario.reset();
      setAviso({ de, texto: "Listo. Se cerraron tus sesiones en otros aparatos." });
    } catch (error) {
      setAviso({ de, texto: error instanceof Error ? error.message : "No se pudo.", mal: true });
    } finally {
      setEnviando(false);
    }
  }
  const mensaje = (de: "clave" | "borrar") => aviso?.de === de && <p role={aviso.mal ? "alert" : "status"} className={aviso.mal ? "mal" : "bien"}>{aviso.texto}</p>;
  return (
    <div className={estilos.ajustes}>
      <details className="detalle">
        <summary>Cambiar la contraseña</summary>
        <form className={estilos.formulario} onSubmit={(evento) => mandar(evento, "clave")}>
          <label className="etiqueta">La de ahora<input className="campo" type="password" name="actual" required maxLength={128} autoComplete="current-password" /></label>
          <label className="etiqueta">La nueva, 10 caracteres o más<input className="campo" type="password" name="nueva" required minLength={10} maxLength={128} autoComplete="new-password" /></label>
          {mensaje("clave")}
          <button className="boton" type="submit" disabled={enviando}>Cambiarla</button>
        </form>
      </details>
      {!esDueno && (
        <details className="detalle">
          <summary>Borrar mi cuenta</summary>
          <form className={estilos.formulario} onSubmit={(evento) => mandar(evento, "borrar")}>
            <p>Se borran tu cuenta, tus jugadas y lo que te quede de Pro. No se puede deshacer.</p>
            <label className="etiqueta">Tu contraseña<input className="campo" type="password" name="clave" required maxLength={128} autoComplete="current-password" /></label>
            {mensaje("borrar")}
            <button className="boton" type="submit" disabled={enviando}>Borrar para siempre</button>
          </form>
        </details>
      )}
    </div>
  );
}
