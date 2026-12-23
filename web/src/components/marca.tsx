import estilos from "./marca.module.css";

/** El nombre partido por la línea. */
export function Marca() {
  return <span className={estilos.marca} translate="no">Línea<i aria-hidden="true" /> Justa</span>;
}
