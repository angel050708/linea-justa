import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { entorno } from "@/lib/entorno";
import { conFormaDeToken } from "@/lib/token";

const PUBLICAS = new Set(["/ingresar", "/registrarse", "/api/sesion", "/api/cuentas/registrar", "/api/salud"]);
/** En la demo pública no hay cuentas: ni entrar, ni registrarse, ni administrar. */
const CERRADAS_EN_DEMO = /^\/(ingresar|registrarse|administracion|api\/(sesion|cuentas|admin))(\/|$)/;

function politica(nonce: string): string {
  const desarrollo = process.env.NODE_ENV === "development";
  return [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${desarrollo ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${desarrollo ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    // Las gráficas ubican sus marcas con atributos style; esto no permite hojas ni scripts en línea.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${desarrollo ? " ws:" : ""}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(entorno().local ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function proxy(solicitud: NextRequest) {
  const { pathname } = solicitud.nextUrl;
  const nombre = entorno().local ? "sesion" : "__Host-sesion";
  let visita: string | null = null;
  if (entorno().demoPublica) {
    if (CERRADAS_EN_DEMO.test(pathname)) {
      return pathname.startsWith("/api/")
        ? NextResponse.json({ error: { codigo: "no_encontrado", mensaje: "En la demo no hay cuentas." } }, { status: 404 })
        : NextResponse.redirect(new URL("/", entorno().appUrl), 303);
    }
    // Cada visita recibe su propia sesión anónima, para que lo que siga no lo vean las demás.
    if (!conFormaDeToken(solicitud.cookies.get(nombre)?.value)) {
      visita = randomBytes(32).toString("base64url");
      solicitud.cookies.set(nombre, visita);
    }
  }
  const cookie = solicitud.cookies.get(nombre)?.value;
  // Solo ahorra el viaje a quien no tiene cookie: si el token sirve lo dice la API, en cada pedido.
  const conSesion = conFormaDeToken(cookie);

  if (!conSesion && !PUBLICAS.has(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: { codigo: "sin_sesion", mensaje: "La sesión venció. Entra de nuevo." } }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/ingresar", entorno().appUrl), 303);
  }

  const nonce = randomBytes(16).toString("base64");
  const csp = politica(nonce);
  const cabeceras = new Headers(solicitud.headers);
  cabeceras.set("x-nonce", nonce);
  cabeceras.set("Content-Security-Policy", csp);
  const respuesta = NextResponse.next({ request: { headers: cabeceras } });
  respuesta.headers.set("Content-Security-Policy", csp);
  if (visita) respuesta.cookies.set(nombre, visita, { httpOnly: true, secure: !entorno().local, sameSite: "lax", path: "/" });
  return respuesta;
}

export const config = { matcher: ["/((?!_next/static|icon.svg|robots.txt).*)"] };
