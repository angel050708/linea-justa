import estilos from "./puntos.module.css";

/** Un balón que se llena de abajo hacia arriba. Acompaña siempre a un texto. */
export function Balon({ llenado }: { llenado: number }) {
  return (
    <svg className={estilos.balon} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.6" className={estilos.hueco} />
      <circle cx="8" cy="8" r="6.6" className={estilos.lleno} style={{ clipPath: `inset(${(1 - llenado) * 100}% 0 0 0)` }} />
    </svg>
  );
}
