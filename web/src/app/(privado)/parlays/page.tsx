import { ArmadorParlay } from "@/components/armador-parlay";
import { Aviso, FallaApi } from "@/components/aviso";
import { ParlayPorPago } from "@/components/parlay-por-pago";
import { ParlaysDelDia } from "@/components/parlay-del-dia";
import { MasEnPro } from "@/components/pro";
import { SelectorFecha } from "@/components/selector-fecha";
import { intentar, obtenerCuenta, obtenerCuotas, obtenerFichas, obtenerJornada, obtenerParlays } from "@/lib/datos";
import { diaLargo } from "@/lib/formato";
import { leerFecha, prepararPicks, type Parametros } from "@/lib/pagina";
import marco from "../marco.module.css";
import estilos from "./parlays.module.css";

export const metadata = { title: "Parlay" };

export default async function Parlays({ searchParams }: { searchParams: Parametros }) {
  const jornada = await intentar(obtenerJornada(await leerFecha(searchParams)));
  if (!jornada.ok) return <FallaApi falla={jornada.falla} que="los parlays" />;
  const { fecha, fechas } = jornada.datos;
  const [respuesta, cuotas, equipos, cuenta] = await Promise.all([intentar(obtenerParlays(fecha)), intentar(obtenerCuotas({ fecha, limite: "1" })), obtenerFichas(), intentar(obtenerCuenta())]);
  const parlays = respuesta.ok ? await Promise.all(respuesta.datos.parlays.map(async (parlay) => ({ parlay, patas: await prepararPicks(parlay.patas) }))) : [];
  return (
    <div className={`${marco.marco} ${estilos.parlays}`}>
      <div className={marco.lado}><ArmadorParlay /></div>
      <div>
        <header className={estilos.cabeza}>
          <h1>Parlay</h1>
          <p className="suave">Solo paga si salen todas. Cada jugada que agregas achica el color.</p>
        </header>
        <div className={marco.bloque}>
          <ParlayPorPago
            titulo="Quiero uno que pague…" idea="Busco las jugadas que mejor llegan a ese pago con los precios de hoy." fecha={fecha}
            casas={cuotas.ok ? cuotas.datos.casas.filter((casa) => casa.lineas > 0) : []}
            equipos={equipos} uso={cuenta.ok ? cuenta.datos.usoHoy.find(({ funcion }) => funcion === "sugerir") : undefined}
          />
        </div>
        <section className={`${marco.bloque} ${estilos.propuestos}`}>
          <div className={estilos.titulo}>
            <h2>Los del {diaLargo(fecha)}</h2>
            <SelectorFecha fecha={fecha} fechas={fechas} ruta="/parlays" />
          </div>
          {!respuesta.ok && <FallaApi falla={respuesta.falla} que="los parlays" />}
          {respuesta.ok && !parlays.length && <Aviso titulo="No hay parlays para este día">Se arman con las jugadas del día, cuando corre el modelo por la mañana.</Aviso>}
          <ParlaysDelDia parlays={porPagoPrimero(parlays)} />
          {respuesta.ok && <MasEnPro cantidad={respuesta.datos.bloqueados} que="ya armados" />}
        </section>
      </div>
    </div>
  );
}

/** Primero los armados para llegar a un pago, de menor a mayor. */
const porPagoPrimero = <T extends { parlay: { cuotaObjetivo: number | null } }>(parlays: T[]) =>
  [...parlays].sort((a, b) => (a.parlay.cuotaObjetivo ?? 1e9) - (b.parlay.cuotaObjetivo ?? 1e9));
