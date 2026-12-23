import "server-only";
import type { JugadorVivo, PartidoVivo, PartidoVivoDetalle, Vivo } from "../contrato";
import { crearAzar, redondear } from "./azar";
import { PLANTELES, breve } from "./jugadores";
import { EN_JUEGO, jornadaDemo, partidoDemo } from "./partidos";
import { hoyEste } from "./fecha";

/** Reparte los puntos del equipo entre los diez primeros según lo que suele anotar cada uno. */
function caja(equipoId: number, puntos: number, minutos: number, partidoId: number): JugadorVivo[] {
  const plantel = PLANTELES.get(equipoId)!.slice(0, 10);
  const pesos = plantel.map((jugador) => jugador.porMinuto.pts * jugador.minutos);
  const suma = pesos.reduce((a, b) => a + b, 0);
  let repartidos = 0;
  return plantel.map((jugador, i): JugadorVivo => {
    const pts = i === plantel.length - 1 ? puntos - repartidos : Math.floor((puntos * pesos[i]!) / suma);
    repartidos += pts;
    const azar = crearAzar(partidoId * 7 + jugador.id);
    const parte = minutos / 48;
    const reb = Math.round(azar.entre(1, 9) * parte);
    const ast = Math.round(azar.entre(0, 8) * parte);
    const fg3 = Math.min(Math.floor(pts / 3), Math.round(azar.entre(0, 4) * parte));
    return {
      jugador: breve(jugador), enCancha: minutos < 48 ? i < 5 : null, titular: i < 5, min: redondear(jugador.minutos * parte, 1),
      pts, reb, ast, fg3, stl: Math.round(azar.entre(0, 2) * parte), blk: Math.round(azar.entre(0, 1) * parte), tov: Math.round(azar.entre(0, 3) * parte),
      faltas: Math.round(azar.entre(0, 4) * parte), tirosMetidos: Math.floor(pts / 2), tirosIntentados: pts,
      proyeccion: minutos < 48 ? { pts: redondear(pts / parte, 1), reb: redondear(reb / parte, 1), ast: redondear(ast / parte, 1), fg3: redondear(fg3 / parte, 1) } : null,
    };
  });
}

export function partidoVivoDemo(id: number): PartidoVivoDetalle {
  const partido = partidoDemo(id);
  const juego = EN_JUEGO[id];
  const estado = juego?.estado ?? (partido.estado === "final" ? "final" : "programado");
  const { local, visita, marcador } = partido;
  const periodo = juego?.periodo ?? (estado === "final" ? 4 : 0);
  const minutos = juego?.minutos ?? 48;
  const jugadores = marcador ? [...caja(visita.id, marcador.visita, minutos, id), ...caja(local.id, marcador.local, minutos, id)] : [];
  const destacados = [visita.id, local.id].flatMap((equipo) => jugadores.filter((uno) => uno.jugador.equipoId === equipo).sort((a, b) => b.pts - a.pts).slice(0, 2));
  const porPeriodo = marcador
    ? Array.from({ length: periodo }, (_, i) => {
      const parte = (total: number) => (i === periodo - 1 ? total - Math.floor(total / periodo) * (periodo - 1) : Math.floor(total / periodo));
      return { periodo: i + 1, local: parte(marcador.local), visita: parte(marcador.visita) };
    })
    : [];
  const jugadas = marcador
    ? destacados.map((uno, i) => ({
      orden: 100 - i, periodo, reloj: juego?.reloj || "0:00", texto: `${uno.jugador.nombre} anota de ${i % 2 ? "tres" : "dos"}`,
      local: marcador.local - i * 2, visita: marcador.visita - i * 2, equipoId: uno.jugador.equipoId,
    }))
    : [];
  const inicial = partido.proyeccion?.final?.probLocal ?? partido.proyeccion?.probLocal ?? null;
  const base: PartidoVivo = {
    partidoId: id, inicio: partido.inicio, local, visita, estado, periodo, reloj: juego?.reloj ?? "", marcador,
    posesion: estado === "en_vivo" ? "visita" : null, ultimaJugada: jugadas[0]?.texto ?? null,
    probLocal: juego && marcador ? redondear(1 / (1 + Math.exp(-(marcador.local - marcador.visita) / 8)), 4) : null,
    probLocalInicial: inicial, atrasado: false, destacados,
  };
  return { ...base, jugadores, porPeriodo, jugadas };
}

export function vivoDemo(fecha: string | null): Vivo {
  const pedida = fecha ?? hoyEste();
  const partidos = jornadaDemo(pedida).partidos.map((partido): PartidoVivo => partidoVivoDemo(partido.id));
  return { fecha: pedida, actualizado: new Date().toISOString(), partidos };
}
