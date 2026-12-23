"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const CADA_MS = 30_000;

/** Ya era la hora y el partido no arranca: vuelve a cargar la página hasta que haya marcador. */
export function EsperarInicio({ partidoId }: { partidoId: number }) {
  const { refresh } = useRouter();
  useEffect(() => {
    const reloj = setInterval(() => document.visibilityState === "visible" && refresh(), CADA_MS);
    return () => clearInterval(reloj);
  }, [partidoId, refresh]);
  return <p className="solo-lector" role="status">El partido está por empezar.</p>;
}
