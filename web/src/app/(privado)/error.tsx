"use client";

import { Aviso } from "@/components/aviso";

export default function ErrorDePagina({ reset }: { error: Error; reset: () => void }) {
  return (
    <Aviso titulo="Esta pantalla falló" accion={<button className="boton" type="button" onClick={reset}>Cargar de nuevo</button>}>
      Los datos están a salvo: solo falló al mostrarlos. Si se repite, revisa los registros del contenedor web.
    </Aviso>
  );
}
