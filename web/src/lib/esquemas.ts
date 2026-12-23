import { z } from "zod";
import { ESTADISTICAS, MERCADOS } from "./etiquetas";

const id = z.int().positive().max(2_147_483_647);
const linea = z.number().min(-400).max(400).multipleOf(0.5);

const camposPata = {
  partidoId: id,
  jugadorId: id.nullable(),
  mercado: z.enum(MERCADOS),
  lado: z.enum(["mas", "menos", "local", "visita"]),
  linea: linea.nullable(),
};
interface Pata {
  jugadorId: number | null;
  mercado: (typeof MERCADOS)[number];
  lado: string;
  linea: number | null;
}
function coherente(valor: Pata): boolean {
  const deJugador = (ESTADISTICAS as readonly string[]).includes(valor.mercado);
  const porEquipo = valor.mercado === "ganador" || valor.mercado === "handicap";
  const ladoCorrecto = porEquipo === (valor.lado === "local" || valor.lado === "visita");
  const lineaCorrecta = (valor.mercado === "ganador") === (valor.linea === null);
  return deJugador === (valor.jugadorId !== null) && ladoCorrecto && lineaCorrecta;
}
const pata = z.strictObject(camposPata).refine(coherente, "La jugada está incompleta");

export const esquemaParlay = z.strictObject({
  patas: z.array(pata).min(2).max(12),
  cuota: z.number().gt(1).max(100_000).nullable(),
});

const jugadores = z.array(id).max(20);
export const esquemaEscenario = z
  .strictObject({ partidoId: id, fuera: jugadores, juegan: jugadores })
  .refine((valor) => valor.fuera.every((jugador) => !valor.juegan.includes(jugador)), "Un jugador no puede estar fuera y jugar");

export const esquemaBusqueda = z.string().trim().min(2).max(40);
export const esquemaFecha = z.iso.date();
export const esquemaId = z.string().regex(/^\d{1,10}$/).transform(Number).pipe(id);

const cuotaDecimal = z.number().gt(1).max(100_000);
const casa = z.string().regex(/^[\w-]{1,40}$/);
export const MAXIMO_TEXTO = 8_000;
export const MAXIMO_RENGLONES = 120;

export const esquemaLineas = z.strictObject({
  fecha: z.iso.date().nullable(),
  texto: z.string().trim().min(1).max(MAXIMO_TEXTO).refine((texto) => texto.split("\n").length <= MAXIMO_RENGLONES, "Demasiados renglones"),
});
export const esquemaSugerencia = z.strictObject({
  fecha: z.iso.date().nullable(),
  cuotaObjetivo: z.number().min(1.5).max(50),
  patasMax: z.int().min(2).max(8),
  casa: casa.nullable(),
  candidatas: z.array(z.strictObject({ ...camposPata, cuota: cuotaDecimal }).refine(coherente, "La jugada está incompleta")).min(1).max(MAXIMO_RENGLONES).nullable(),
});

export const esquemaSeguir = z.strictObject({
  jugadas: z.array(z.strictObject({ ...camposPata, cuota: cuotaDecimal }).refine(coherente, "La jugada está incompleta")).min(1).max(8),
  nombre: z.string().trim().max(60).nullable(),
  cuota: z.number().gt(1).max(1_000_000).nullable(),
});

const clave = z.string().min(1).max(128);
export const esquemaRegistro = z.strictObject({
  usuario: z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,30}$/),
  nombre: z.string().trim().min(1).max(60),
  correo: z.string().trim().toLowerCase().max(254).nullable(),
  clave,
  invitacion: z.string().trim().max(40).nullable(),
  mayorDeEdad: z.literal(true),
});
export const esquemaCambiarClave = z.strictObject({ actual: clave, nueva: clave });
export const esquemaBorrar = z.strictObject({ clave });
export const esquemaDarPro = z.strictObject({ usuarioId: id, dias: z.int().min(1).max(400), referencia: z.string().trim().max(100).nullable() });
export const esquemaSuspender = z.strictObject({ usuarioId: id, suspendida: z.boolean() });
export const esquemaInvitacion = z.strictObject({ usos: z.int().min(1).max(500), diasPro: z.int().min(0).max(90), vence: z.iso.datetime().nullable() });
