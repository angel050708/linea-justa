import "server-only";
import type { Cuotas, Estado, EvaluacionParlay, JugadorDetalle, Lideres, ParlaysDia, Pick, PicksDia, PeticionEscenario, PeticionLineas, PeticionParlay, PeticionSugerencia, TramoRiesgo } from "../contrato";
import { ErrorApi } from "../errores";
import { esEstadistica } from "../etiquetas";
import { distribucionDePata } from "../jugadas";
import { fraccionBanca, repartir, valorEsperado } from "../probabilidad";
import { redondear } from "./azar";
import { EQUIPOS } from "./equipos";
import { JUGADORES, breve, historialDe, mediaBase, promediar } from "./jugadores";
import { cuentasDemo, gastarDemo, personaDemo } from "./cuentas";
import { cuotasDemo, evaluarLineasDemo, sugerirDemo } from "./cuotas";
import { hoyEste } from "./fecha";
import { capturaDemo } from "./lineas";
import { defensaDemo, detallesDelDia, escenarioDemo, jornadaDemo, partidoDemo } from "./partidos";
import { combinar, parlaysDe } from "./picks";
import { rendimientoDemo } from "./rendimiento";
import { partidoVivoDemo, vivoDemo } from "./vivo";

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function responderDemo(ruta: string, consulta: URLSearchParams, cuerpo: unknown, metodo: string, token: string | null): unknown {
  const deCuentas = cuentasDemo(ruta, consulta, cuerpo, metodo, token);
  if (deCuentas) return deCuentas;
  const quien = personaDemo(token);
  const gratis = quien.usuario.plan === "gratis";
  const fecha = consulta.get("fecha");
  const id = Number(ruta.split("/")[2]);
  if (/^\/partidos\/\d+$/.test(ruta)) return { ...partidoDemo(id), picks: gratis ? partidoDemo(id).picks.filter((pick) => delPlan(picksDel(null)).includes(pick.id)) : partidoDemo(id).picks };
  if (/^\/jugadores\/\d+$/.test(ruta)) return jugadorDemo(id);
  if (/^\/vivo\/\d+$/.test(ruta)) return partidoVivoDemo(id);
  switch (ruta) {
    case "/vivo": return vivoDemo(fecha);
    case "/estado": return estadoDemo();
    case "/jornada": return jornadaDemo(fecha);
    case "/picks": return picksDemo(fecha, gratis);
    case "/parlays": return parlaysDemo(fecha, gratis);
    case "/jugadores": return buscar(consulta.get("buscar") ?? "");
    case "/defensa": return defensaDemo(consulta.get("ventana") === "15" ? "15" : "temporada");
    case "/lideres": return lideresDemo(consulta.get("estadistica"));
    case "/rendimiento": return rendimientoDemo();
    case "/parlay/evaluar": return evaluar(cuerpo as PeticionParlay);
    case "/cuotas": return recortar(cuotasDemo(consulta), gratis);
    case "/lineas/evaluar": gastarDemo(quien, "tu_casa"); return evaluarLineasDemo(cuerpo as PeticionLineas);
    case "/parlay/sugerir": gastarDemo(quien, "sugerir"); return sugerirDemo(cuerpo as PeticionSugerencia);
    case "/escenario": gastarDemo(quien, "escenario"); return escenarioDemo(cuerpo as PeticionEscenario);
    default: throw new ErrorApi("no_encontrado");
  }
}

const CUPOS = { valor: 1, referencia: 2, arriesgado: 1 };
const LINEAS_GRATIS = 5;

/** Los mismos cupos que aplica la API (motor/cuentas/planes.py). */
const delPlan = (picks: Pick[]) =>
  (["valor", "referencia", "arriesgado"] as const).flatMap((tipo) => picks.filter((pick) => pick.tipo === tipo && pick.resultado === "pendiente").sort((a, b) => (b.ev ?? 0) - (a.ev ?? 0)).slice(0, CUPOS[tipo]).map(({ id }) => id));

function picksDemo(fecha: string | null, gratis: boolean): PicksDia {
  const todos = picksDel(fecha);
  const visibles = gratis ? todos.filter((pick) => pick.resultado !== "pendiente" || delPlan(todos).includes(pick.id)) : todos;
  const ocultos = (tipo: Pick["tipo"]) => todos.filter((pick) => pick.tipo === tipo).length - visibles.filter((pick) => pick.tipo === tipo).length;
  return { fecha: fecha ?? hoyEste(), picks: visibles, bloqueados: { valor: ocultos("valor"), referencia: ocultos("referencia"), arriesgado: ocultos("arriesgado") }, tramos: TRAMOS };
}
function parlaysDemo(fecha: string | null, gratis: boolean): ParlaysDia {
  const todos = parlaysDe(picksDel(fecha));
  const visibles = gratis ? todos.filter((parlay) => parlay.resultado !== "pendiente").concat(todos.filter((parlay) => parlay.resultado === "pendiente").slice(0, 1)) : todos;
  return { fecha: fecha ?? hoyEste(), parlays: visibles, bloqueados: todos.length - visibles.length };
}
const recortar = (cuotas: Cuotas, gratis: boolean): Cuotas =>
  gratis ? { ...cuotas, lineas: cuotas.lineas.slice(0, LINEAS_GRATIS).map((una) => ({ ...una, movimiento: null })), total: Math.min(cuotas.total, LINEAS_GRATIS), bloqueadas: Math.max(0, cuotas.total - LINEAS_GRATIS) } : cuotas;

const TRAMOS: TramoRiesgo[] = [
  { desde: 3, hasta: 4, jugadas: 1840, salieron: 497, roi: -0.08 },
  { desde: 4, hasta: 6, jugadas: 1320, salieron: 238, roi: -0.12 },
  { desde: 6, hasta: 10, jugadas: 640, salieron: 74, roi: -0.17 },
];

const picksDel = (fecha: string | null) => detallesDelDia(fecha ?? hoyEste()).flatMap((partido) => partido.picks);

function estadoDemo(): Estado {
  const hoy = hoyEste();
  return {
    ultimaCorrida: { inicio: `${hoy}T12:40:00Z`, fin: `${hoy}T12:52:00Z`, estado: "ok" },
    proximaCorrida: `${hoy}T22:00:00Z`, versionModelo: "2026.12.1", entrenadoEn: `${hoy}T06:00:00Z`, datosHasta: hoy, propsConCuotas: true, cuotasActualizadas: capturaDemo(),
    fuentes: [
      { nombre: "Box scores", actualizada: `${hoy}T12:31:00Z` },
      { nombre: "Lesiones", actualizada: `${hoy}T12:10:00Z` },
      { nombre: "Kalshi", actualizada: capturaDemo() },
      { nombre: "Polymarket", actualizada: capturaDemo() },
    ],
  };
}

const buscar = (texto: string) => JUGADORES.filter((jugador) => sinTildes(jugador.nombre).includes(sinTildes(texto))).slice(0, 20).map(breve);

function jugadorDemo(id: number): JugadorDetalle {
  const jugador = JUGADORES.find((candidato) => candidato.id === id);
  if (!jugador) throw new ErrorApi("no_encontrado");
  const partidos = historialDe(jugador, hoyEste());
  const hoy = detallesDelDia(hoyEste());
  const lesion = hoy.flatMap((partido) => partido.lesiones).find((candidata) => candidata.jugador.id === id);
  const rivales = [...new Set(partidos.map((partido) => partido.rivalId))].map((equipoId) => {
    const contra = partidos.filter((partido) => partido.rivalId === equipoId);
    return { equipoId, juegos: contra.length, promedios: promediar(contra) };
  });
  return {
    jugador: breve(jugador), equipo: EQUIPOS[jugador.equipoId - 1]!, estado: lesion?.estado ?? "disponible", motivo: lesion?.motivo ?? null,
    temporada: promediar(partidos), ultimos10: promediar(partidos.slice(0, 10)),
    casa: promediar(partidos.filter((partido) => partido.esLocal)), fuera: promediar(partidos.filter((partido) => !partido.esLocal)),
    partidos, rivales, proximas: hoy.flatMap((partido) => partido.proyecciones).filter((proyeccion) => proyeccion.jugador.id === id),
  };
}

function lideresDemo(pedida: string | null): Lideres {
  const estadistica = esEstadistica(pedida) ? pedida : "pts";
  const filas = JUGADORES.map((jugador) => {
    const valor = mediaBase(jugador, estadistica);
    return { jugador: breve(jugador), valor: redondear(valor, 1), porMinuto36: redondear((valor / jugador.minutos) * 36, 1), juegos: 26 };
  });
  return { estadistica, filas: filas.sort((a, b) => b.valor - a.valor).slice(0, 25) };
}

function evaluar({ patas, cuota }: PeticionParlay): EvaluacionParlay {
  const probabilidades = patas.map((pata) => {
    const apuesta = distribucionDePata(pata, partidoDemo(pata.partidoId));
    if (!apuesta) throw new ErrorApi("invalido", "Una de las jugadas ya no tiene proyección. Quítala y vuelve a calcular.");
    return repartir(apuesta.distribucion, apuesta.umbral, apuesta.sentido).gana;
  });
  const cuentas = combinar(probabilidades, patas.map((pata) => pata.partidoId));
  const reparto = { gana: cuentas.probConjunta, nula: 0, pierde: 1 - cuentas.probConjunta };
  return {
    patas: probabilidades.map((prob) => ({ prob: redondear(prob, 4) })), ...cuentas,
    correlacion: redondear(cuentas.probConjunta / cuentas.probIndependiente - 1, 3),
    ev: cuota === null ? null : redondear(valorEsperado(reparto, cuota), 4),
    fraccionBanca: cuota === null ? null : redondear(fraccionBanca(reparto, cuota), 4),
  };
}
