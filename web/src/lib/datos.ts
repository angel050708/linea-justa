import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { pedir } from "./api";
import { tonoEquipo } from "./color";
import type {
  Boleta, Cuenta, Invitacion, PataCuota, Personas, Seguidas, Sesion, Usuario,
  Cuotas, Equipo, Estadistica, Estado, EvaluacionParlay, Jornada, JugadorBreve, JugadorDetalle, Lideres, LineasEvaluadas, ParlaysDia, PartidoDetalle,
  PeticionEscenario, PeticionLineas, PeticionParlay, PartidoVivoDetalle, PeticionSugerencia, PicksDia, Rendimiento, RespuestaEscenario, Sugerencias, TablaDefensa, Vivo,
} from "./contrato";
import { ErrorApi, type Falla } from "./errores";
import type { Ficha } from "./jugadas";

export const obtenerEstado = cache(() => pedir<Estado>("/estado"));
export const obtenerJornada = cache((fecha?: string) => pedir<Jornada>("/jornada", { parametros: { fecha } }));
export const obtenerPartido = cache((id: number) => pedir<PartidoDetalle>(`/partidos/${id}`));
export const obtenerVivo = cache((fecha?: string) => pedir<Vivo>("/vivo", { parametros: { fecha } }));
export const obtenerPartidoVivo = cache((id: number) => pedir<PartidoVivoDetalle>(`/vivo/${id}`));
export const obtenerPicks = cache((fecha: string) => pedir<PicksDia>("/picks", { parametros: { fecha } }));
export const obtenerParlays = cache((fecha: string) => pedir<ParlaysDia>("/parlays", { parametros: { fecha } }));
export const buscarJugadores = (buscar: string) => pedir<JugadorBreve[]>("/jugadores", { parametros: { buscar } });
export const obtenerJugador = cache((id: number) => pedir<JugadorDetalle>(`/jugadores/${id}`));
export const obtenerDefensa = cache((ventana: TablaDefensa["ventana"]) => pedir<TablaDefensa>("/defensa", { parametros: { ventana } }));
export const obtenerLideres = cache((estadistica: Estadistica) => pedir<Lideres>("/lideres", { parametros: { estadistica } }));
export const obtenerRendimiento = cache(() => pedir<Rendimiento>("/rendimiento"));
export const obtenerCuotas = (parametros: Record<string, string | undefined>) => pedir<Cuotas>("/cuotas", { parametros });
export const evaluarLineas = (cuerpo: PeticionLineas) => pedir<LineasEvaluadas>("/lineas/evaluar", { cuerpo, esperaMs: 15_000 });
export const sugerirParlay = (cuerpo: PeticionSugerencia) => pedir<Sugerencias>("/parlay/sugerir", { cuerpo, esperaMs: 20_000 });
export const evaluarParlay = (cuerpo: PeticionParlay) => pedir<EvaluacionParlay>("/parlay/evaluar", { cuerpo, esperaMs: 15_000 });
export const calcularEscenario = (cuerpo: PeticionEscenario) => pedir<RespuestaEscenario>("/escenario", { cuerpo, esperaMs: 30_000 });

export const entrar = (cuerpo: { usuario: string; clave: string }) => pedir<Sesion>("/cuentas/entrar", { cuerpo, publica: true, esperaMs: 15_000 });
export const registrar = (cuerpo: { usuario: string; nombre: string; correo: string | null; clave: string; invitacion: string | null; mayorDeEdad: true }) =>
  pedir<Sesion>("/cuentas/registrar", { cuerpo, publica: true, esperaMs: 15_000 });
export const obtenerModoRegistro = () => pedir<{ modo: "cerrado" | "invitacion" | "abierto" }>("/cuentas/registro", { publica: true });
export const obtenerCuenta = cache(() => pedir<Cuenta>("/cuentas/yo"));
export const salir = () => pedir<{ ok: true }>("/cuentas/salir", { cuerpo: {} });
export const cambiarClave = (cuerpo: { actual: string; nueva: string }) => pedir<Sesion>("/cuentas/clave", { cuerpo, esperaMs: 15_000 });
export const borrarCuenta = (cuerpo: { clave: string }) => pedir<{ ok: true }>("/cuentas/borrar", { cuerpo, esperaMs: 15_000 });
export const obtenerSeguidas = () => pedir<Seguidas>("/seguidas");
export const seguir = (cuerpo: { jugadas: PataCuota[]; nombre: string | null; cuota: number | null }) => pedir<Boleta>("/seguidas", { cuerpo, esperaMs: 15_000 });
export const dejarDeSeguir = (id: number) => pedir<{ ok: true }>(`/seguidas/${id}`, { metodo: "DELETE" });
export const obtenerPersonas = (buscar: string, desde: number) => pedir<Personas>("/admin/personas", { parametros: { buscar, desde: String(desde) } });
export const darPro = (cuerpo: { usuarioId: number; dias: number; referencia: string | null }) => pedir<Usuario>("/admin/pro", { cuerpo });
export const suspender = (cuerpo: { usuarioId: number; suspendida: boolean }) => pedir<Usuario>("/admin/suspender", { cuerpo });
export const obtenerInvitaciones = () => pedir<Invitacion[]>("/admin/invitaciones");
export const crearInvitacion = (cuerpo: { usos: number; diasPro: number; vence: string | null }) => pedir<Invitacion>("/admin/invitaciones", { cuerpo });

const MAXIMO_POR_CONSULTA = 200;
const MAXIMO_CONSULTAS = 5;

/** Todas las líneas de un partido o de un jugador, juntando las páginas que hagan falta. */
export async function obtenerCuotasCompletas(parametros: Record<string, string | undefined>): Promise<Cuotas> {
  const pagina = (numero: number) => obtenerCuotas({ ...parametros, limite: String(MAXIMO_POR_CONSULTA), desde: String(numero * MAXIMO_POR_CONSULTA) });
  const primera = await pagina(0);
  const faltan = Math.min(MAXIMO_CONSULTAS, Math.ceil(primera.total / MAXIMO_POR_CONSULTA)) - 1;
  const resto = await Promise.all(Array.from({ length: Math.max(0, faltan) }, (_, i) => pagina(i + 1)));
  return { ...primera, lineas: [primera, ...resto].flatMap((una) => una.lineas) };
}

/** El contrato no tiene una lista de equipos: la tabla de defensas es la que trae los 30. */
export async function obtenerEquipos(): Promise<Map<number, Equipo>> {
  const tabla = await intentar(obtenerDefensa("temporada"));
  return new Map(tabla.ok ? tabla.datos.equipos.map((equipo) => [equipo.id, equipo]) : []);
}

export type Intento<T> = { ok: true; datos: T } | { ok: false; falla: Falla };

/** Convierte las fallas de la API en un valor que la página puede explicar. Sin sesión, manda a entrar. */
export async function intentar<T>(promesa: Promise<T>): Promise<Intento<T>> {
  try {
    return { ok: true, datos: await promesa };
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorApi)) throw error;
    if (error.falla === "sin_sesion") redirect("/ingresar");
    return { ok: false, falla: error.falla };
  }
}

/** Sigla y color de cada equipo, para pintar jugadas en el navegador. */
export async function obtenerFichas(): Promise<Record<number, Ficha>> {
  return Object.fromEntries([...(await obtenerEquipos())].map(([id, equipo]) => [id, { abrev: equipo.abrev, tono: tonoEquipo(equipo) }]));
}
