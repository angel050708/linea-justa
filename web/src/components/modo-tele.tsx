"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import estilos from "./modo-tele.module.css";

/** El marcador a pantalla completa, para dejarlo puesto en la tele o en la mesa sin que se apague la pantalla. */
export function ModoTele({ marcador, children }: { marcador: ReactNode; children?: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    let bloqueo: WakeLockSentinel | null = null;
    let vigente = true;
    const despierta = async () => {
      if (document.visibilityState !== "visible") return;
      const nuevo = await navigator.wakeLock?.request("screen").catch(() => null);
      if (vigente) bloqueo = nuevo ?? null;
      else void nuevo?.release();
    };
    const cerrar = () => setAbierto(false);
    const alCambiar = () => !document.fullscreenElement && cerrar();
    const alTeclear = (evento: KeyboardEvent) => evento.key === "Escape" && cerrar();
    void despierta();
    // El iPhone no deja poner una página a pantalla completa: ahí la capa fija hace el trabajo.
    void caja.current?.requestFullscreen?.().catch(() => undefined);
    document.addEventListener("visibilitychange", despierta);
    document.addEventListener("fullscreenchange", alCambiar);
    document.addEventListener("keydown", alTeclear);
    return () => {
      vigente = false;
      void bloqueo?.release();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      document.removeEventListener("visibilitychange", despierta);
      document.removeEventListener("fullscreenchange", alCambiar);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierto]);

  return (
    <div ref={caja} className={estilos.tele} data-abierto={abierto || undefined}>
      {marcador}
      <div className={estilos.controles}>
        <button type="button" className="boton" data-suave aria-pressed={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? "Salir" : "Modo tele"}</button>
        {children}
      </div>
    </div>
  );
}
