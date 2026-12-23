import "server-only";
import type { Boleta, Cuenta, Invitacion, PataCuota, Personas, Sesion, UsoDiario, Usuario } from "../contrato";
import { entorno } from "../entorno";
import { ErrorApi } from "../errores";
import { avanceCon } from "../mias";
import { crearAzar } from "./azar";
import { partidoDemo } from "./partidos";
import { partidoVivoDemo } from "./vivo";

/** Cuentas de ejemplo: angel (dueño), pro y gratis. Todas entran con la misma clave de pruebas. */
export const CLAVE_DEMO = "solo-para-pruebas";
const TOPES: Record<UsoDiario["funcion"], number> = { tu_casa: 3, sugerir: 2, escenario: 1, seguir: 10 };
const MAXIMO_GRATIS = 3;
/** Topes de la demo pública: está abierta a cualquiera y todo vive en memoria. */
const MAXIMO_VISITAS = 500;
const MAXIMO_POR_VISITA = 20;
const CREADA = "2026-12-01T15:00:00Z";

/** Lo que puede traer el cuerpo de cualquiera de estas rutas. */
interface Datos {
  usuario: string; clave: string; actual?: string; nombre: string; invitacion: string; usos: number; diasPro: number; vence: string | null; usuarioId: number; suspendida: boolean;
}
interface Persona {
  usuario: Usuario;
  suspendida: boolean;
  usos: Record<string, number>;
  boletas: { id: number; jugadas: PataCuota[]; creada: string }[];
}
interface Memoria {
  personas: Persona[];
  invitaciones: Invitacion[];
  sesiones: Map<string, number>;
  /** Solo las que siguen alguna jugada. */
  visitas: Map<string, Persona>;
  siguiente: number;
}
const persona = (id: number, usuario: string, nombre: string, rol: Usuario["rol"], plan: Usuario["plan"]): Persona => ({
  usuario: { id, usuario, nombre, correo: null, rol, plan, proHasta: plan === "pro" && rol !== "dueno" ? "2027-01-20T06:00:00Z" : null, creado: CREADA }, suspendida: false, usos: {}, boletas: [],
});

// Next arma varios paquetes del servidor: la memoria tiene que ser una sola.
const lugar = globalThis as typeof globalThis & { __lineaDemo?: Memoria };
const memoria: Memoria = (lugar.__lineaDemo ??= {
  personas: [persona(1, "angel", "Ángel", "dueno", "pro"), persona(2, "pro", "Persona Pro", "persona", "pro"), persona(3, "gratis", "Persona Gratis", "persona", "gratis")],
  invitaciones: [], sesiones: new Map(), visitas: new Map(), siguiente: 100,
});

function abrir(quien: Persona): Sesion {
  const token = crypto.randomUUID().replaceAll("-", "").padEnd(43, "x");
  memoria.sesiones.set(token, quien.usuario.id);
  return { token, vence: "2027-01-20T06:00:00Z", usuario: quien.usuario };
}

function recordarVisita(token: string, quien: Persona) {
  memoria.visitas.delete(token);
  memoria.visitas.set(token, quien);
  if (memoria.visitas.size > MAXIMO_VISITAS) memoria.visitas.delete(memoria.visitas.keys().next().value!);
}

export function personaDemo(token: string | null): Persona {
  if (entorno().demoPublica && token) return memoria.visitas.get(token) ?? persona(0, "visita", "Visita", "persona", "pro");
  const id = token && memoria.sesiones.get(token);
  const quien = memoria.personas.find(({ usuario, suspendida }) => usuario.id === id && !suspendida);
  if (!quien) throw new ErrorApi("sin_sesion");
  return quien;
}

export function gastarDemo(quien: Persona, funcion: UsoDiario["funcion"]) {
  const usados = quien.usos[funcion] ?? 0;
  if (quien.usuario.plan === "gratis" && usados >= TOPES[funcion]) throw new ErrorApi("limite_diario");
  quien.usos[funcion] = usados + 1;
}

/** Null si la ruta no es de cuentas. */
export function cuentasDemo(ruta: string, consulta: URLSearchParams, cuerpo: unknown, metodo: string, token: string | null): object | null {
  const datos = (cuerpo ?? {}) as Datos;
  if (entorno().demoPublica && /^\/cuentas\/(registro|entrar|registrar)$/.test(ruta)) throw new ErrorApi("no_encontrado");
  if (ruta === "/cuentas/registro") return { modo: "invitacion" };
  if (ruta === "/cuentas/entrar") {
    const quien = memoria.personas.find(({ usuario, suspendida }) => usuario.usuario === String(datos.usuario).toLowerCase() && !suspendida);
    if (!quien || datos.clave !== CLAVE_DEMO) throw new ErrorApi("credenciales");
    return abrir(quien);
  }
  if (ruta === "/cuentas/registrar") return registrar(datos);
  if (!/^\/(cuentas|seguidas|admin)/.test(ruta)) return null;
  const quien = personaDemo(token);
  if (ruta === "/cuentas/yo") return cuentaDe(quien);
  if (entorno().demoPublica) {
    if (!ruta.startsWith("/seguidas")) throw new ErrorApi("no_encontrado");
    if (metodo === "POST") {
      quien.boletas.length = Math.min(quien.boletas.length, MAXIMO_POR_VISITA - 1);
      recordarVisita(token!, quien);
    }
  }
  if (ruta === "/cuentas/salir") return hecho(() => memoria.sesiones.delete(token!));
  if (ruta === "/cuentas/clave" && datos.actual === CLAVE_DEMO) return abrir(quien);
  if (ruta === "/cuentas/clave" || ruta === "/cuentas/borrar") {
    if ((datos.actual ?? datos.clave) !== CLAVE_DEMO) throw new ErrorApi("invalido", "La contraseña actual no es correcta.");
    return hecho(() => ruta.endsWith("borrar") && (memoria.personas = memoria.personas.filter((una) => una !== quien)));
  }
  if (ruta.startsWith("/seguidas")) return boletas(quien, ruta, cuerpo as { jugadas: PataCuota[] }, metodo);
  if (quien.usuario.rol !== "dueno") throw new ErrorApi("prohibido");
  return administrar(ruta, consulta, datos, metodo);
}

const hecho = (accion: () => unknown) => {
  accion();
  return { ok: true };
};

function cuentaDe({ usuario, usos }: Persona): Cuenta {
  return { usuario, usoHoy: (Object.keys(TOPES) as UsoDiario["funcion"][]).map((funcion) => ({ funcion, usados: usos[funcion] ?? 0, limite: usuario.plan === "pro" ? null : TOPES[funcion] })) };
}

function registrar(datos: Datos): Sesion {
  const invitacion = memoria.invitaciones.find(({ codigo, usos, usados }) => codigo === datos.invitacion && usados < usos);
  if (!invitacion) throw new ErrorApi("invalido", "Necesitas un código de invitación válido.");
  if (String(datos.clave).length < 10) throw new ErrorApi("invalido", "La contraseña necesita entre 10 y 128 caracteres.");
  if (memoria.personas.some(({ usuario }) => usuario.usuario === datos.usuario)) throw new ErrorApi("invalido", "Ese nombre de usuario ya está en uso.");
  invitacion.usados += 1;
  const nueva = persona(memoria.siguiente++, datos.usuario, datos.nombre, "persona", invitacion.diasPro ? "pro" : "gratis");
  memoria.personas.push(nueva);
  return abrir(nueva);
}

function boletas(quien: Persona, ruta: string, cuerpo: { jugadas: PataCuota[] }, metodo: string): object {
  const esPro = quien.usuario.plan === "pro";
  if (metodo === "DELETE") {
    const id = Number(ruta.split("/")[2]);
    if (!quien.boletas.some((una) => una.id === id)) throw new ErrorApi("no_encontrado");
    return hecho(() => (quien.boletas = quien.boletas.filter((una) => una.id !== id)));
  }
  if (metodo === "POST") {
    if (!esPro && quien.boletas.length >= MAXIMO_GRATIS) throw new ErrorApi("requiere_pro", "En el plan gratis puedes seguir hasta 3 jugadas a la vez.");
    const nueva = { id: memoria.siguiente++, jugadas: cuerpo.jugadas, creada: new Date().toISOString() };
    quien.boletas.unshift(nueva);
    return presentar(nueva, esPro);
  }
  return { boletas: quien.boletas.map((una) => presentar(una, esPro)), maximo: esPro ? null : MAXIMO_GRATIS };
}

function presentar({ id, jugadas, creada }: Persona["boletas"][number], esPro: boolean): Boleta {
  const lista = jugadas.map((pata) => {
    const vivo = partidoVivoDemo(pata.partidoId);
    const partido = partidoDemo(pata.partidoId);
    const jugador = partido.proyecciones.find((una) => una.jugador.id === pata.jugadorId)?.jugador ?? vivo.jugadores.find((uno) => uno.jugador.id === pata.jugadorId)?.jugador ?? null;
    const actual = avanceCon.actual(pata, vivo);
    const avance = actual === null ? null : avanceCon(pata, actual, vivo.estado === "final");
    return {
      ...pata, enfrentamiento: `${partido.visita.abrev} @ ${partido.local.abrev}`, inicio: partido.inicio, estado: vivo.estado, periodo: vivo.periodo, reloj: vivo.reloj, jugador,
      equipoId: jugador?.equipoId ?? (pata.lado === "visita" ? partido.visita.id : pata.lado === "local" ? partido.local.id : null), actual, probInicial: 0.5,
      probAhora: esPro ? 0.4 + crearAzar(id).entre(0, 20) / 100 : null, resultado: avance?.resultado ?? ("pendiente" as const),
    };
  });
  const resultado = lista.some((una) => una.resultado === "pierde") ? "pierde" : lista.every((una) => una.resultado === "gana") ? "gana" : "pendiente";
  return { id, nombre: null, creada, cuota: jugadas.reduce((producto, { cuota }) => producto * cuota, 1), resultado, probInicial: 0.3, probAhora: esPro ? 0.35 : null, jugadas: lista };
}

function administrar(ruta: string, consulta: URLSearchParams, datos: Datos, metodo: string): object {
  const admin = ({ usuario, suspendida }: Persona) => ({ ...usuario, suspendida, ultimaVisita: CREADA });
  if (ruta === "/admin/personas") {
    const buscar = (consulta.get("buscar") ?? "").toLowerCase();
    const personas = memoria.personas.filter(({ usuario }) => `${usuario.usuario} ${usuario.nombre}`.toLowerCase().includes(buscar)).map(admin);
    return { total: memoria.personas.length, pro: memoria.personas.filter(({ usuario }) => usuario.plan === "pro").length, personas } satisfies Personas;
  }
  if (ruta === "/admin/invitaciones") {
    if (metodo === "GET") return memoria.invitaciones;
    const nueva: Invitacion = { codigo: crypto.randomUUID().slice(0, 12), usos: datos.usos, usados: 0, diasPro: datos.diasPro, vence: datos.vence, creada: new Date().toISOString() };
    memoria.invitaciones.unshift(nueva);
    return nueva;
  }
  const quien = memoria.personas.find(({ usuario }) => usuario.id === datos.usuarioId);
  if (!quien) throw new ErrorApi("no_encontrado");
  if (ruta === "/admin/pro") Object.assign(quien.usuario, { plan: "pro", proHasta: "2027-01-20T06:00:00Z" });
  else quien.suspendida = datos.suspendida;
  return admin(quien);
}
