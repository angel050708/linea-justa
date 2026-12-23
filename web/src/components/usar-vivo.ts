"use client";

import { useEffect, useState } from "react";

const CADA_MS = 15_000;

/** Vuelve a pedir el dato cada 15 s, solo con la pestaña a la vista y mientras haya algo que seguir. */
export function useVivo<T>(inicial: T, direccion: string, seguir: (datos: T) => boolean): T {
  const [datos, setDatos] = useState(inicial);
  const activo = seguir(datos);
  useEffect(() => {
    if (!activo) return;
    let vigente = true;
    const pedir = async () => {
      if (document.visibilityState !== "visible") return;
      // Si falla se conserva lo último; la siguiente vuelta lo intenta otra vez.
      const respuesta = await fetch(direccion, { cache: "no-store" }).catch(() => null);
      if (!respuesta?.ok) return;
      const nuevos = (await respuesta.json().catch(() => null)) as T | null;
      if (vigente && nuevos) setDatos(nuevos);
    };
    const reloj = setInterval(pedir, CADA_MS);
    document.addEventListener("visibilitychange", pedir);
    return () => {
      vigente = false;
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", pedir);
    };
  }, [activo, direccion]);
  return datos;
}
