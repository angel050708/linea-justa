"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const ANCHA = "(min-width: 62rem)";
const suscribir = (avisar: () => void) => {
  const consulta = matchMedia(ANCHA);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
};

/** Monta el contenido solo en ese tamaño: esconderlo con CSS dejaría dos copias pidiendo los mismos datos. */
export function SoloEn({ pantalla, children }: { pantalla: "telefono" | "ancha"; children: ReactNode }) {
  const ancha = useSyncExternalStore(suscribir, () => matchMedia(ANCHA).matches, () => null);
  return ancha === (pantalla === "ancha") ? children : null;
}
