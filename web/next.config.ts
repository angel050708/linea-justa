import type { NextConfig } from "next";

const cabeceras = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // "no-referrer" haría que los formularios lleguen con Origin: null y fallaría la revisión de origen.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Los navegadores la ignoran en http, así que no estorba en localhost.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const configuracion: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  typedRoutes: false,
  images: { unoptimized: true },
  headers: async () => [{ source: "/:ruta*", headers: cabeceras }],
};

export default configuracion;
