// Deja el prototipo en un solo archivo para abrirlo en cualquier parte: capturas/linea-justa-prototipo.html
import { readFileSync, writeFileSync } from "node:fs";
const leer = (ruta, tipo = "utf8") => readFileSync(new URL(ruta, import.meta.url), tipo);
const estilos = leer("estilos.css").replace(/url\("(fuentes\/[^"]+)"\)/g, (_, ruta) => `url("data:font/woff2;base64,${leer(ruta, "base64")}")`);
const pagina = leer("index.html")
  .replace('<link rel="stylesheet" href="estilos.css">', () => `<style>${estilos}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, ruta) => `<script>${leer(ruta)}</script>`);
writeFileSync("capturas/linea-justa-prototipo.html", pagina);
