import type { PartidoVivo, TramoRiesgo } from "./contrato";
import { entero } from "./formato";

export const yaEmpezo = (inicio: string, ahora = Date.now()) => Date.parse(inicio) <= ahora;

export const enJuego = ({ estado }: Pick<PartidoVivo, "estado">) => estado === "en_vivo" || estado === "descanso";

/** Vale la pena seguir preguntando: algo se juega o ya debería haber empezado. */
export const hayQueSeguir = (partidos: Pick<PartidoVivo, "estado" | "inicio">[]) =>
  partidos.some((partido) => enJuego(partido) || (partido.estado === "programado" && yaEmpezo(partido.inicio)));

const ORDINAL = ["1.er", "2.º", "3.er", "4.º"];

export const nombrePeriodo = (periodo: number) =>
  periodo <= 4 ? `${ORDINAL[periodo - 1]} cuarto` : periodo === 5 ? "Prórroga" : `Prórroga ${periodo - 4}`;
export const periodoCorto = (periodo: number) => (periodo <= 4 ? `${periodo}.º` : periodo === 5 ? "PR" : `PR${periodo - 4}`);

/** En qué momento va: "2.º cuarto, 6:00", "Medio tiempo", "Final". */
export function momento({ estado, periodo, reloj }: Pick<PartidoVivo, "estado" | "periodo" | "reloj">): string {
  if (estado === "final") return "Final";
  if (estado === "programado") return "Por empezar";
  if (estado === "descanso" && periodo === 2) return "Medio tiempo";
  if (periodo < 1) return "Empezando";
  if (estado === "descanso" || !reloj) return `Fin del ${nombrePeriodo(periodo).toLowerCase()}`;
  return `${nombrePeriodo(periodo)}, ${reloj}`;
}

/** Qué pasó con las jugadas que pagaban eso. Se cuenta sobre 100 para no hablar de porcentajes. */
export function historiaDeTramo({ desde, hasta, jugadas, salieron, roi }: TramoRiesgo): string {
  const pago = hasta === null ? `${entero(desde)} o más` : `entre ${entero(desde)} y ${entero(hasta)}`;
  const saldo = Math.round(Math.abs(roi) * 100);
  const final = saldo === 0 ? "a la larga se quedó igual" : `a la larga se ${roi < 0 ? "perdieron" : "ganaron"} ${saldo} de cada 100 apostados`;
  return `De cada 100 jugadas que pagaban ${pago} salieron ${Math.round((salieron / jugadas) * 100)}, y ${final}.`;
}

/** Lo mismo en corto, para el reloj del marcador: "3.er 1:30". */
export function momentoCorto(partido: Pick<PartidoVivo, "estado" | "periodo" | "reloj">): string {
  if (partido.estado === "en_vivo" && partido.reloj && partido.periodo >= 1) return `${partido.periodo <= 4 ? ORDINAL[partido.periodo - 1] : periodoCorto(partido.periodo)} ${partido.reloj}`;
  return partido.estado === "descanso" && partido.periodo === 2 ? "Medio tiempo" : partido.estado === "descanso" ? "Descanso" : momento(partido);
}

/** Por cuánto tiene que ganar lo que queda el que va abajo. Es una resta, no una predicción. */
export function loQueNecesita({ marcador, estado, periodo, local, visita }: Pick<PartidoVivo, "marcador" | "estado" | "periodo" | "local" | "visita">): string | null {
  if (!marcador || !enJuego({ estado }) || periodo < 1) return null;
  const ventaja = marcador.local - marcador.visita;
  if (ventaja === 0) return "Empatados: gana quien gane lo que queda.";
  return `${(ventaja > 0 ? visita : local).nombre} necesita ganar lo que queda por ${Math.abs(ventaja) + 1}.`;
}

const RACHA_MINIMA = 6;

/** Puntos seguidos de un solo equipo hasta este momento. Las jugadas llegan de la más nueva a la más vieja. */
export function racha(jugadas: { local: number; visita: number }[]): { lado: "local" | "visita"; puntos: number } | null {
  const puntos = { local: 0, visita: 0 };
  for (let i = 0; i + 1 < jugadas.length; i += 1) {
    const local = jugadas[i]!.local - jugadas[i + 1]!.local;
    const visita = jugadas[i]!.visita - jugadas[i + 1]!.visita;
    if ((local > 0 && puntos.visita + visita > 0) || (visita > 0 && puntos.local + local > 0)) break;
    puntos.local += Math.max(0, local);
    puntos.visita += Math.max(0, visita);
  }
  const lado = puntos.local > 0 ? "local" : "visita";
  return puntos[lado] >= RACHA_MINIMA ? { lado, puntos: puntos[lado] } : null;
}
