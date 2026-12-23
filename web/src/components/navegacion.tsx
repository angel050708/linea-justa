"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBoleto } from "./boleto";
import estilos from "./navegacion.module.css";

/** Cinco secciones. Las que tienen más de una vista las muestran como pestañas arriba del contenido. */
const SECCIONES: { nombre: string; de: string[]; vistas?: [ruta: string, nombre: string][] }[] = [
  { nombre: "Hoy", de: ["/", "/partidos"] },
  { nombre: "Jugadas", de: ["/picks", "/cuotas", "/parlays"], vistas: [["/picks", "Las del día"], ["/parlays", "Parlay"], ["/cuotas", "Quién paga más"], ["/cuotas/tu-casa", "Tu casa"]] },
  { nombre: "Mías", de: ["/mias"] },
  { nombre: "Explorar", de: ["/jugadores", "/defensas", "/rendimiento"], vistas: [["/jugadores", "Jugadores"], ["/defensas", "Defensas"], ["/rendimiento", "Aciertos"]] },
  { nombre: "Cuenta", de: ["/cuenta", "/administracion"] },
];
const esDe = (ruta: string, actual: string) => (ruta === "/" ? actual === "/" : actual === ruta || actual.startsWith(`${ruta}/`));

export function Navegacion() {
  const actual = usePathname();
  return (
    <nav className={estilos.nav} aria-label="Secciones">
      <ul>
        {SECCIONES.map(({ nombre, de }) => (
          <li key={nombre}><Link href={de[0]!} aria-current={de.some((ruta) => esDe(ruta, actual)) ? "page" : undefined}>{nombre}{nombre === "Mías" && <PorSeguir />}</Link></li>
        ))}
      </ul>
    </nav>
  );
}

export function Vistas() {
  const actual = usePathname();
  const vistas = SECCIONES.find(({ de }) => de.some((ruta) => esDe(ruta, actual)))?.vistas;
  if (!vistas?.some(([ruta]) => ruta === actual)) return null;
  return (
    <nav className={estilos.vistas} aria-label="Vistas">
      {vistas.map(([ruta, nombre]) => <Link key={ruta} href={ruta} aria-current={ruta === actual ? "page" : undefined}>{nombre}</Link>)}
    </nav>
  );
}

/** Lo que tienes armado y todavía no sigues. */
function PorSeguir() {
  const { patas } = useBoleto();
  if (!patas.length) return null;
  return <span key={patas.length} className={estilos.cuenta}>{patas.length}<span className="solo-lector"> en tu parlay</span></span>;
}
