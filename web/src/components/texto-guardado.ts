"use client";

import { useCallback, useSyncExternalStore } from "react";

const oyentes = new Set<() => void>();
function suscribir(avisar: () => void) {
  oyentes.add(avisar);
  window.addEventListener("storage", avisar);
  return () => {
    oyentes.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}

/** Un texto que se queda solo en este navegador. */
export function useTextoGuardado(llave: string): [string, (texto: string) => void] {
  const texto = useSyncExternalStore(suscribir, () => localStorage.getItem(llave) ?? "", () => "");
  const guardar = useCallback((nuevo: string) => {
    if (nuevo) localStorage.setItem(llave, nuevo);
    else localStorage.removeItem(llave);
    oyentes.forEach((avisar) => avisar());
  }, [llave]);
  return [texto, guardar];
}
