import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import "./globals.css";

const letra = localFont({ src: "../fonts/sofia-sans-latin-wght-normal.woff2", weight: "1 1000", variable: "--letra", adjustFontFallback: false });
const cartel = localFont({ src: "../fonts/sofia-sans-extra-condensed-latin-wght-normal.woff2", weight: "1 1000", variable: "--cartel", adjustFontFallback: false });
/** Letras que van aparte y que sí salen en nombres: ć, č, ģ, ņ, š. */
const letraExtendida = localFont({
  src: "../fonts/sofia-sans-latin-ext-wght-normal.woff2", weight: "1 1000", variable: "--letra-extendida", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+2C60-2C7F, U+A720-A7FF" }],
});
const cartelExtendido = localFont({
  src: "../fonts/sofia-sans-extra-condensed-latin-ext-wght-normal.woff2", weight: "1 1000", variable: "--cartel-extendido", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+2C60-2C7F, U+A720-A7FF" }],
});

export const metadata: Metadata = {
  title: { default: "Línea Justa", template: "%s | Línea Justa" },
  description: "Proyecciones de la NBA y el precio desde el que cada jugada vale la pena.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function Raiz({ children }: { children: ReactNode }) {
  const tema = (await cookies()).get("tema")?.value;
  return (
    <html lang="es-HN" data-tema={tema === "claro" || tema === "oscuro" ? tema : undefined} className={[letra, cartel, letraExtendida, cartelExtendido].map((una) => una.variable).join(" ")}>
      <body>{children}</body>
    </html>
  );
}
