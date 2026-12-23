import type {
  DefensaPosicion, Equipo, Estadistica, EstadoJugador, Factor, Jornada, Lesion, PartidoDetalle, PartidoResumen, PerfilEquipo, Proyeccion,
  ProyeccionPartido, RespuestaEscenario, PeticionEscenario, TablaDefensa,
} from "../contrato";
import { ErrorApi } from "../errores";
import { ESTADISTICAS } from "../etiquetas";
import { binomialNegativa, crearAzar, redondear } from "./azar";
import { EQUIPOS, equipoDemo } from "./equipos";
import { hoyEste, sumarDias } from "./fecha";
import { DISPERSION, PLANTELES, breve, historialDe, mediaBase, promediar, type Basica, type JugadorDemo, PARTES } from "./jugadores";
import { picksDePartido } from "./picks";

interface Cruce {
  id: number;
  dia: -1 | 0 | 1;
  visita: string;
  local: string;
  horaUtc: string;
  margen: number;
  total: number;
  handicapMercado: number;
  totalMercado: number;
}

const CRUCES: Cruce[] = [
  { id: 9001, dia: 0, visita: "DEN", local: "OKC", horaUtc: "01:00", margen: 6.4, total: 231.8, handicapMercado: -4.5, totalMercado: 229.5 },
  { id: 9002, dia: 0, visita: "MIA", local: "GSW", horaUtc: "03:00", margen: 1.7, total: 219.4, handicapMercado: -3.5, totalMercado: 221.5 },
  { id: 9003, dia: 0, visita: "NYK", local: "CLE", horaUtc: "00:30", margen: -2.6, total: 226.1, handicapMercado: 1.5, totalMercado: 225.5 },
  { id: 8901, dia: -1, visita: "BOS", local: "PHI", horaUtc: "00:00", margen: -5.1, total: 222.7, handicapMercado: 5.5, totalMercado: 223.5 },
  { id: 8902, dia: -1, visita: "SAS", local: "DAL", horaUtc: "01:30", margen: 3.3, total: 228.9, handicapMercado: -2.5, totalMercado: 226.5 },
  { id: 9101, dia: 1, visita: "MIN", local: "LAL", horaUtc: "03:30", margen: 0, total: 0, handicapMercado: 0, totalMercado: 0 },
  { id: 9102, dia: 1, visita: "ORL", local: "MIL", horaUtc: "01:00", margen: 0, total: 0, handicapMercado: 0, totalMercado: 0 },
];

/** Bajas del día por equipo: puesto en el plantel y estado. */
const BAJAS: Record<string, [puesto: number, estado: EstadoJugador, motivo: string][]> = {
  OKC: [[4, "fuera", "Esguince de tobillo izquierdo"]],
  DEN: [[1, "dudoso", "Rodilla derecha, inflamación"], [7, "fuera", "Descanso"]],
  GSW: [[3, "probable", "Molestia en la espalda"]],
  MIA: [[0, "improbable", "Contractura en la pantorrilla"]],
  CLE: [[8, "fuera", "Fractura en la mano"]],
  NYK: [[2, "dudoso", "Enfermedad"]],
};
const PROB_JUGAR: Record<EstadoJugador, number> = { disponible: 1, probable: 0.85, dudoso: 0.5, improbable: 0.2, fuera: 0 };

const cruceDe = (id: number) => {
  const cruce = CRUCES.find((candidato) => candidato.id === id);
  if (!cruce) throw new ErrorApi("no_encontrado");
  return cruce;
};

/** Aproximación logística de la normal acumulada. */
const acumulada = (z: number) => 1 / (1 + Math.exp(-1.702 * z));

const SIGMA_MARGEN = 12.6;
const PESO_MODELO = 0.1;

/** `cambio` es lo que mueve un escenario: el mercado todavía no lo sabe, así que se suma entero. */
function proyectar(cruce: Cruce, cambio = { margen: 0, total: 0 }): ProyeccionPartido {
  const sigmaMargen = SIGMA_MARGEN;
  const margen = cruce.margen + cambio.margen;
  const total = cruce.total + cambio.total;
  const margenFinal = PESO_MODELO * cruce.margen - (1 - PESO_MODELO) * cruce.handicapMercado + cambio.margen;
  return {
    puntosLocal: redondear((total + margen) / 2, 1), puntosVisita: redondear((total - margen) / 2, 1),
    margen: redondear(margen, 1), total: redondear(total, 1), sigmaMargen, sigmaTotal: 17.8,
    probLocal: redondear(acumulada(margen / sigmaMargen), 4), ritmo: redondear(total / 2.29, 1),
    final: {
      margen: redondear(margenFinal, 1), total: redondear(PESO_MODELO * cruce.total + (1 - PESO_MODELO) * cruce.totalMercado + cambio.total, 1),
      probLocal: redondear(acumulada(margenFinal / sigmaMargen), 4),
    },
  };
}

/** De los partidos de hoy, uno va en juego, otro en el medio tiempo y el tercero (9001) aún no empieza. */
export const EN_JUEGO: Record<number, { estado: "en_vivo" | "descanso"; periodo: number; reloj: string; minutos: number; marcador: { local: number; visita: number } }> = {
  9003: { estado: "en_vivo", periodo: 2, reloj: "6:00", minutos: 18, marcador: { local: 41, visita: 47 } },
  9002: { estado: "descanso", periodo: 2, reloj: "", minutos: 24, marcador: { local: 58, visita: 52 } },
};
/** Los de hoy se ubican respecto a la hora actual para que el ejemplo se vea igual a cualquier hora. */
function inicioDemo(cruce: Cruce, hoy: string): string {
  if (cruce.dia !== 0) return `${sumarDias(hoy, cruce.dia + 1)}T${cruce.horaUtc}:00Z`;
  const enMinutos = EN_JUEGO[cruce.id] ? -75 : 180;
  return new Date(Date.now() + enMinutos * 60_000).toISOString();
}

function resumir(cruce: Cruce, hoy: string): PartidoResumen {
  const local = equipoDemo(cruce.local);
  const visita = equipoDemo(cruce.visita);
  const conProyeccion = cruce.dia !== 1;
  const probMercado = redondear(acumulada(-cruce.handicapMercado / 12.6), 4);
  const azar = crearAzar(cruce.id);
  const margenReal = Math.round(cruce.margen + azar.normal() * 9) || 1;
  const totalReal = Math.round(cruce.total + azar.normal() * 12);
  const puntosLocal = Math.round((totalReal + margenReal) / 2);
  return {
    id: cruce.id,
    inicio: inicioDemo(cruce, hoy),
    estado: cruce.dia === -1 ? "final" : EN_JUEGO[cruce.id] ? "en_juego" : "programado",
    local, visita,
    marcador: cruce.dia === -1 ? { local: puntosLocal, visita: puntosLocal - margenReal } : (EN_JUEGO[cruce.id]?.marcador ?? null),
    proyeccion: conProyeccion ? proyectar(cruce) : null,
    mercado: conProyeccion
      ? {
          handicapLocal: cruce.handicapMercado, total: cruce.totalMercado, probLocalSinMargen: probMercado,
          cuotaLocal: redondear(0.955 / probMercado, 2), cuotaVisita: redondear(0.955 / (1 - probMercado), 2),
        }
      : null,
    bajas: { local: cuentaBajas(cruce.local), visita: cuentaBajas(cruce.visita) },
  };
}
const cuentaBajas = (abrev: string) => (BAJAS[abrev] ?? []).filter(([, estado]) => estado === "fuera" || estado === "improbable").length;

export function jornadaDemo(fecha: string | null): Jornada {
  const hoy = hoyEste();
  const pedida = fecha ?? hoy;
  const partidos = CRUCES.filter((cruce) => sumarDias(hoy, cruce.dia) === pedida).map((cruce) => resumir(cruce, hoy));
  return { fecha: pedida, fechas: [-1, 0, 1].map((dia) => sumarDias(hoy, dia)), partidos: partidos.sort((a, b) => a.inicio.localeCompare(b.inicio)) };
}

const FACTORES: [Factor["clave"], (rival: string, efecto: number) => string][] = [
  ["rival", (rival, efecto) => `${rival} concede ${efecto >= 1 ? "más" : "menos"} de lo normal a esta posición`],
  ["ritmo", (_, efecto) => (efecto >= 1 ? "Se espera un partido con más posesiones" : "Se espera un partido lento")],
  ["forma", (_, efecto) => (efecto >= 1 ? "Viene por encima de su promedio" : "Viene por debajo de su promedio")],
  ["bajas", (_, efecto) => (efecto >= 1 ? "Hay tiros disponibles por ausencias" : "Vuelven compañeros que reparten tiros")],
  ["minutos", (_, efecto) => (efecto >= 1 ? "Debería jugar algo más de lo habitual" : "Riesgo de paliza: puede jugar menos")],
];

function factoresDe(jugador: JugadorDemo, estadistica: Estadistica, rival: Equipo): Factor[] {
  const azar = crearAzar(jugador.id * 31 + ESTADISTICAS.indexOf(estadistica) * 7 + rival.id);
  return FACTORES.map(([clave, texto]) => {
    const efecto = redondear(1 + azar.normal() * 0.035, 3);
    return { clave, efecto, texto: texto(rival.abrev, efecto) };
  }).sort((a, b) => Math.abs(b.efecto - 1) - Math.abs(a.efecto - 1));
}

const estadoDe = (jugador: JugadorDemo, abrev: string): EstadoJugador => {
  const puesto = PLANTELES.get(jugador.equipoId)!.indexOf(jugador);
  return (BAJAS[abrev] ?? []).find(([candidato]) => candidato === puesto)?.[1] ?? "disponible";
};

function proyectarEquipo(cruce: Cruce, hoy: string, equipo: Equipo, rival: Equipo, esLocal: boolean, ausentes: Set<number>): Proyeccion[] {
  const plantel = PLANTELES.get(equipo.id)!;
  const juegan = plantel.filter((jugador) => !ausentes.has(jugador.id));
  const cargaPerdida = plantel.filter((jugador) => ausentes.has(jugador.id)).reduce((suma, jugador) => suma + jugador.minutos, 0);
  const reparto = 1 + (cargaPerdida / 240) * 0.75;
  return juegan.flatMap((jugador) => {
    const partidos = historialDe(jugador, hoy);
    const temporada = promediar(partidos);
    const recientes = promediar(partidos.slice(0, 10));
    const estadoJugador = estadoDe(jugador, equipo.abrev);
    return ESTADISTICAS.map((estadistica): Proyeccion => {
      const factores = factoresDe(jugador, estadistica, rival);
      const mediaModelo = mediaBase(jugador, estadistica) * reparto * factores.reduce((producto, factor) => producto * factor.efecto, 1);
      const conMercado = jugador.minutos > 20 && estadistica !== "tov";
      const media = conMercado ? mediaModelo * (1 + crearAzar(jugador.id * 53 + ESTADISTICAS.indexOf(estadistica)).normal() * 0.05) : mediaModelo;
      const pmf = binomialNegativa(media, DISPERSION[estadistica]);
      const lineaReferencia = Math.max(0.5, Math.floor(media) + 0.5);
      const sumar = (promedios: Record<Basica, number>) => redondear(PARTES[estadistica].reduce((suma, parte) => suma + promedios[parte], 0), 1);
      return {
        partidoId: cruce.id, jugador: breve(jugador), rivalId: rival.id, esLocal, estadistica,
        media: redondear(media, 2), conMercado, mediaModelo: redondear(mediaModelo, 2), minutos: redondear(Math.min(41, jugador.minutos * (1 + (reparto - 1) * 0.6)), 1),
        estadoJugador: estadoJugador === "fuera" ? "disponible" : estadoJugador,
        probJugar: PROB_JUGAR[estadoJugador] || 1, pmf, lineaReferencia,
        probMas: redondear(pmf.slice(Math.ceil(lineaReferencia)).reduce((suma, p) => suma + p, 0), 4),
        promedioTemporada: sumar(temporada), promedio10: sumar(recientes), factores,
      };
    });
  });
}

function lesionesDe(cruce: Cruce, hoy: string): Lesion[] {
  return [cruce.visita, cruce.local].flatMap((abrev) =>
    (BAJAS[abrev] ?? []).map(([puesto, estado, motivo]) => {
      const jugador = PLANTELES.get(equipoDemo(abrev).id)![puesto]!;
      return { jugador: breve(jugador), estado, motivo, minutosPromedio: jugador.minutos, actualizado: `${hoy}T12:10:00Z` };
    }),
  );
}

const ausentesIniciales = (cruce: Cruce, hoy: string) =>
  new Set(lesionesDe(cruce, hoy).filter((lesion) => lesion.estado === "fuera").map((lesion) => lesion.jugador.id));

function proyeccionesDe(cruce: Cruce, hoy: string, ausentes: Set<number>): Proyeccion[] {
  const local = equipoDemo(cruce.local);
  const visita = equipoDemo(cruce.visita);
  return [...proyectarEquipo(cruce, hoy, visita, local, false, ausentes), ...proyectarEquipo(cruce, hoy, local, visita, true, ausentes)];
}

const memoria = new Map<string, PartidoDetalle>();

export function partidoDemo(id: number): PartidoDetalle {
  const hoy = hoyEste();
  const clave = `${hoy}:${id}`;
  const guardado = memoria.get(clave);
  if (guardado) return guardado;
  const cruce = cruceDe(id);
  const resumen = resumir(cruce, hoy);
  const proyecciones = cruce.dia === 1 ? [] : proyeccionesDe(cruce, hoy, ausentesIniciales(cruce, hoy));
  const sinPicks: PartidoDetalle = {
    ...resumen,
    equipos: { local: perfilDe(resumen.local), visita: perfilDe(resumen.visita) },
    lesiones: lesionesDe(cruce, hoy),
    proyecciones,
    picks: [],
  };
  const detalle = { ...sinPicks, picks: picksDePartido(sinPicks) };
  if (memoria.size > 20) memoria.clear();
  memoria.set(clave, detalle);
  return detalle;
}

export const detallesDelDia = (fecha: string) => jornadaDemo(fecha).partidos.map((partido) => partidoDemo(partido.id));

export function escenarioDemo({ partidoId, fuera, juegan }: PeticionEscenario): RespuestaEscenario {
  const hoy = hoyEste();
  const cruce = cruceDe(partidoId);
  const originales = ausentesIniciales(cruce, hoy);
  const ausentes = new Set([...originales].filter((id) => !juegan.includes(id)).concat(fuera));
  const local = equipoDemo(cruce.local);
  const peso = (id: number, signo: 1 | -1) => {
    const jugador = [...PLANTELES.get(local.id)!, ...PLANTELES.get(equipoDemo(cruce.visita).id)!].find((candidato) => candidato.id === id);
    if (!jugador) throw new ErrorApi("invalido", "Ese jugador no está en este partido.");
    const puntos = jugador.porMinuto.pts * jugador.minutos * 0.24;
    return { margen: signo * (jugador.equipoId === local.id ? puntos : -puntos), total: signo * puntos * 0.6 };
  };
  const cambios = [
    ...fuera.filter((id) => !originales.has(id)).map((id) => peso(id, -1)),
    ...juegan.filter((id) => originales.has(id)).map((id) => peso(id, 1)),
  ];
  const cambio = cambios.reduce((suma, uno) => ({ margen: suma.margen + uno.margen, total: suma.total + uno.total }), { margen: 0, total: 0 });
  return { partidoId, proyeccion: proyectar(cruce, cambio), proyecciones: proyeccionesDe(cruce, hoy, ausentes) };
}

const POSICIONES = ["todas", "G", "F", "C"] as const;
const CONCEDE_LIGA: Record<(typeof POSICIONES)[number], Record<DefensaPosicion["estadistica"], number>> = {
  todas: { pts: 114.2, reb: 43.8, ast: 26.4, fg3: 13.2, stl: 7.9, blk: 4.9 },
  G: { pts: 48.3, reb: 11.9, ast: 14.6, fg3: 7.1, stl: 3.7, blk: 0.9 },
  F: { pts: 41.7, reb: 16.4, ast: 7.7, fg3: 4.9, stl: 2.7, blk: 1.6 },
  C: { pts: 24.2, reb: 15.5, ast: 4.1, fg3: 1.2, stl: 1.5, blk: 2.4 },
};

export function defensaDemo(ventana: TablaDefensa["ventana"]): TablaDefensa {
  const filas = POSICIONES.flatMap((posicion) =>
    (Object.keys(CONCEDE_LIGA.todas) as DefensaPosicion["estadistica"][]).flatMap((estadistica, columna) => {
      const base = EQUIPOS.map((equipo) => {
        const azar = crearAzar(equipo.id * 97 + POSICIONES.indexOf(posicion) * 13 + columna * 5 + (ventana === "15" ? 4_000 : 0));
        const indice = redondear(1 + azar.normal() * (ventana === "15" ? 0.075 : 0.05), 3);
        return { equipoId: equipo.id, posicion, estadistica, concede: redondear(CONCEDE_LIGA[posicion][estadistica] * indice, 1), indice };
      });
      const orden = base.map((fila) => fila.indice).sort((a, b) => b - a);
      return base.map((fila) => ({ ...fila, puesto: orden.indexOf(fila.indice) + 1 }));
    }),
  );
  return { ventana, equipos: EQUIPOS, filas };
}

function perfilDe(equipo: Equipo): PerfilEquipo {
  const azar = crearAzar(equipo.id * 211);
  const victorias = Math.round(azar.entre(8, 22));
  const ofensiva = redondear(azar.entre(108, 121), 1);
  const defensiva = redondear(azar.entre(107, 119), 1);
  return {
    equipoId: equipo.id, victorias, derrotas: 29 - victorias, ofensiva, defensiva, ritmo: redondear(azar.entre(96, 104), 1),
    puestoOfensiva: Math.min(30, Math.max(1, Math.round((121 - ofensiva) * 2.3))),
    puestoDefensiva: Math.min(30, Math.max(1, Math.round((defensiva - 107) * 2.5))),
    diasDescanso: Math.floor(azar.entre(0, 4)),
    ultimos: Array.from({ length: 10 }, () => (azar.siguiente() < victorias / 29 ? "G" : "P")),
    defensa: defensaDemo("temporada").filas.filter((fila) => fila.equipoId === equipo.id),
  };
}
