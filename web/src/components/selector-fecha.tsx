import Link from "next/link";
import { diaCorto, mayuscula } from "@/lib/formato";
import estilos from "./selector-fecha.module.css";

/** Muestra la fecha elegida con dos días a cada lado. */
export function SelectorFecha({ fecha, fechas, ruta }: { fecha: string; fechas: string[]; ruta: string }) {
  const todas = [...new Set([...fechas, fecha])].sort();
  const actual = todas.indexOf(fecha);
  const inicio = Math.max(0, Math.min(actual - 2, todas.length - 5));
  const visibles = todas.slice(inicio, inicio + 5);
  if (visibles.length < 2) return null;
  return (
    <nav className={estilos.selector} aria-label="Cambiar de día">
      {visibles.map((dia) => (
        <Link key={dia} href={`${ruta}?fecha=${dia}`} aria-current={dia === fecha ? "date" : undefined}>{mayuscula(diaCorto(dia))}</Link>
      ))}
    </nav>
  );
}
