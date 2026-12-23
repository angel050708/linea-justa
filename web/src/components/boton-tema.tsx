"use client";

import estilos from "./cascaron.module.css";

function alternar() {
  const raiz = document.documentElement;
  const elegido = raiz.dataset.tema;
  const oscuro = elegido ? elegido === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches;
  const nuevo = oscuro ? "claro" : "oscuro";
  raiz.dataset.tema = nuevo;
  document.cookie = `tema=${nuevo}; path=/; max-age=31536000; samesite=lax`;
}

export function BotonTema() {
  return (
    <button className={estilos.accion} type="button" onClick={alternar} aria-label="Cambiar entre tema claro y oscuro" title="Cambiar tema">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
      </svg>
    </button>
  );
}
