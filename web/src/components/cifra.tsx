"use client";

import { useState } from "react";
import estilos from "./cifra.module.css";

/** Un número que, al cambiar, rueda solo en los dígitos nuevos. Quien lo use escribe aparte el valor para lectores de pantalla. */
export function Cifra({ valor }: { valor: number }) {
  const texto = String(valor);
  const [visto, setVisto] = useState({ texto, antes: texto });
  if (visto.texto !== texto) setVisto({ texto, antes: visto.texto });
  const antes = visto.antes.padStart(texto.length);
  return (
    <span className={estilos.cifra} aria-hidden="true">
      {[...texto].map((digito, i) => {
        const cambio = digito !== antes[i];
        return (
          <span key={`${texto.length - i}:${digito}`} className={estilos.digito}>
            <span className={cambio ? estilos.entra : undefined}>{digito}</span>
            {cambio && antes[i] !== " " && <span className={estilos.sale}>{antes[i]}</span>}
          </span>
        );
      })}
    </span>
  );
}
