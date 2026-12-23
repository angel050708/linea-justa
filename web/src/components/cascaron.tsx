import Link from "next/link";
import type { ReactNode } from "react";
import { REPOSITORIO } from "@/lib/repositorio";
import { BotonTema } from "./boton-tema";
import estilos from "./cascaron.module.css";
import { Marca } from "./marca";
import { Navegacion, Vistas } from "./navegacion";

export function Cascaron({ demo, publica, children }: { demo: boolean; publica: boolean; children: ReactNode }) {
  return (
    <>
      <a className={estilos.salto} href="#contenido">Ir al contenido</a>
      {demo && (
        <p className={estilos.demo} role="note">
          <strong>Datos de ejemplo.</strong> Jugadores y cuotas inventados.{publica && <> <a className="enlace" href={REPOSITORIO}>Ver el código</a></>}
        </p>
      )}
      <header className={estilos.cabecera}>
        <div className={estilos.interior}>
          <Link href="/" className={estilos.inicio}><Marca /></Link>
          <Navegacion />
          <div className={estilos.acciones}>
            <BotonTema />
          </div>
        </div>
      </header>
      <main id="contenido" className={estilos.contenido} tabIndex={-1}><Vistas />{children}</main>
      <footer className={estilos.pie}>
        <p>
          Solo para mayores de 18 años. Son probabilidades, no garantías: hasta una buena jugada se pierde seguido. Apuesta solo lo que puedas perder y
          para si deja de ser un juego.
        </p>
      </footer>
    </>
  );
}
