"use client";

import { useState } from "react";
import { dibujar, type Tarjeta } from "@/lib/tarjeta";

/** Arma una imagen y abre el menú de compartir del teléfono. Donde no existe, la descarga. */
export function Compartir({ tarjeta }: { tarjeta: Tarjeta }) {
  const [aviso, setAviso] = useState("");
  async function compartir() {
    setAviso("");
    const lienzo = document.createElement("canvas");
    await document.fonts.ready;
    dibujar(lienzo, tarjeta);
    const imagen = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/png"));
    if (!imagen) return setAviso("No se pudo crear la imagen.");
    const archivo = new File([imagen], "linea-justa.png", { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [archivo] })) {
      // Cerrar el menú sin elegir nada también llega como error: no hay nada que avisar.
      return void navigator.share({ files: [archivo] }).catch(() => undefined);
    }
    const direccion = URL.createObjectURL(archivo);
    Object.assign(document.createElement("a"), { href: direccion, download: archivo.name }).click();
    setTimeout(() => URL.revokeObjectURL(direccion), 10_000);
    setAviso("Imagen descargada.");
  }
  return (
    <>
      <button type="button" className="boton" data-suave onClick={compartir}>Compartir</button>
      <span role="status" className={aviso ? undefined : "solo-lector"}>{aviso}</span>
    </>
  );
}
