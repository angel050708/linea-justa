"use client";

export default function ErrorGlobal({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="es-HN">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "3rem 1.5rem" }}>
        <h1>Línea Justa no pudo abrir</h1>
        <p>Carga de nuevo la página. Si sigue igual, revisa los registros del contenedor web.</p>
        <button type="button" onClick={reset}>Cargar de nuevo</button>
      </body>
    </html>
  );
}
