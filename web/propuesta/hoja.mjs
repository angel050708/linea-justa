// Junta varias capturas en una sola imagen para revisarlas de un vistazo: node propuesta/hoja.mjs salida.png ancho a.png b.png
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
const [salida, ancho, ...fotos] = process.argv.slice(2);
const navegador = await chromium.launch({ args: ["--allow-file-access-from-files"] });
const pagina = await navegador.newPage({ viewport: { width: Number(ancho) * fotos.length + 16 * (fotos.length + 1), height: 600 } });
await pagina.goto(new URL("./index.html", import.meta.url).href);
await pagina.setContent(`<body style="margin:16px;display:flex;gap:16px;align-items:start;background:#888">${fotos.map((f) => `<img src="${pathToFileURL(`capturas/${f}`)}" style="width:${ancho}px;display:block">`).join("")}`);
await pagina.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
await pagina.screenshot({ path: `capturas/${salida}`, fullPage: true });
await navegador.close();
