import type { MetricaEstadistica, PuntoCalibracion, Rendimiento } from "../contrato";
import { crearAzar, redondear } from "./azar";
import { hoyEste, sumarDias } from "./fecha";

const ERRORES: [MetricaEstadistica["estadistica"], number][] = [["pts", 4.71], ["reb", 1.94], ["ast", 1.42], ["fg3", 0.91], ["stl", 0.72], ["blk", 0.51], ["tov", 0.88], ["pra", 6.32]];

function calibracion(): PuntoCalibracion[] {
  const azar = crearAzar(55);
  return (["todas", "pts", "reb", "ast", "fg3"] as const).flatMap((estadistica) =>
    Array.from({ length: 9 }, (_, i) => {
      const predicha = 0.1 + i * 0.1;
      const muestras = Math.round((estadistica === "todas" ? 21_000 : 4_200) * (1 - Math.abs(predicha - 0.5) * 1.5));
      const observada = predicha + (0.5 - predicha) * 0.05 + azar.normal() * (estadistica === "todas" ? 0.008 : 0.02);
      return { estadistica, predicha: redondear(predicha, 2), observada: redondear(observada, 3), muestras };
    }),
  );
}

export function rendimientoDemo(): Rendimiento {
  const azar = crearAzar(812);
  const hoy = hoyEste();
  let unidades = 0;
  const serie = Array.from({ length: 30 }, (_, i) => {
    const total = 4 + Math.floor(azar.entre(0, 4));
    const aciertos = Array.from({ length: total }).filter(() => azar.siguiente() < 0.55).length;
    unidades += aciertos * 0.88 - (total - aciertos);
    return { fecha: sumarDias(hoy, i - 30), aciertos, total, unidades: redondear(unidades, 2) };
  });
  const liquidados = serie.reduce((suma, dia) => suma + dia.total, 0);
  const aciertos = serie.reduce((suma, dia) => suma + dia.aciertos, 0);
  const parte = (fraccion: number) => Math.round(liquidados * fraccion);
  return {
    contraMercado: {
      desde: "2026-11-03", hasta: "2026-12-20", partidos: 312, mercados: 18_900,
      porMercado: [
        { mercado: "pts", muestras: 18_900, logLossModelo: 0.6021, logLossMercado: 0.5874, logLossMezcla: 0.5869, peso: 0.1 },
        { mercado: "reb", muestras: 7_400, logLossModelo: 0.5932, logLossMercado: 0.5841, logLossMezcla: 0.5834, peso: 0.14 },
        { mercado: "ast", muestras: 6_100, logLossModelo: 0.5718, logLossMercado: 0.5716, logLossMezcla: 0.5702, peso: 0.32 },
        { mercado: "ganador", muestras: 312, logLossModelo: 0.6188, logLossMercado: 0.5923, logLossMezcla: 0.5921, peso: 0.06 },
      ],
      estrategia: [
        { evMinimo: 0, apuestas: 7_812, aciertos: 3_402, unidades: -515.6, roi: -0.066, error: 0.012 },
        { evMinimo: 0.03, apuestas: 5_204, aciertos: 2_180, unidades: -333.1, roi: -0.064, error: 0.015 },
        { evMinimo: 0.06, apuestas: 2_960, aciertos: 1_175, unidades: -136.2, roi: -0.046, error: 0.02 },
        { evMinimo: 0.1, apuestas: 1_120, aciertos: 402, unidades: 21.3, roi: 0.019, error: 0.036 },
      ],
    },
    validacion: {
      version: "2026.12.1", temporadas: ["2022-23", "2023-24", "2024-25", "2025-26"],
      porEstadistica: ERRORES.map(([estadistica, mae]) => ({
        estadistica, muestras: 96_400, mae, maeTemporada: redondear(mae * 1.062, 2), maeUltimos10: redondear(mae * 1.094, 2),
        maeMultiplicativo: redondear(mae * 1.047, 2), logLoss: 0.664, logLossBase: 0.681, errorCalibracion: 0.011,
      })),
      calibracion: calibracion(),
      partido: { juegos: 4_920, maeMargen: 10.4, maeTotal: 14.1, logLossGanador: 0.607, aciertoGanador: 0.671 },
    },
    registro: {
      liquidados, aciertos, tasa: aciertos / liquidados, esperada: 0.562, unidades: redondear(unidades, 2),
      roi: redondear(unidades / liquidados, 4), clvMedio: 0.012,
      porMercado: [
        { mercado: "pts", liquidados: parte(0.34), aciertos: parte(0.18), esperada: 0.56 },
        { mercado: "reb", liquidados: parte(0.2), aciertos: parte(0.12), esperada: 0.57 },
        { mercado: "ast", liquidados: parte(0.18), aciertos: parte(0.09), esperada: 0.55 },
        { mercado: "handicap", liquidados: parte(0.16), aciertos: parte(0.08), esperada: 0.54 },
        { mercado: "total", liquidados: parte(0.12), aciertos: parte(0.07), esperada: 0.55 },
      ],
      serie,
    },
  };
}
