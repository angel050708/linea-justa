import Link from "next/link";
import { Aviso, FallaApi } from "@/components/aviso";
import type { PataGuardada } from "@/components/boleto";
import { EstadoDatos } from "@/components/estado-datos";
import { Explorador } from "@/components/explorador";
import { FilaPick } from "@/components/fila-pick";
import { LasTuyas } from "@/components/mis-boletas";
import { Muro } from "@/components/muro";
import { MasEnPro } from "@/components/pro";
import { PublicadasEnVivo } from "@/components/publicadas-en-vivo";
import { SelectorFecha } from "@/components/selector-fecha";
import { SoloEn } from "@/components/solo-en";
import type { Jornada } from "@/lib/contrato";
import { nombreCasa } from "@/lib/cuotas";
import { intentar, obtenerEstado, obtenerFichas, obtenerJornada, obtenerPicks, obtenerVivo } from "@/lib/datos";
import { cuota, diaLargo, mayuscula } from "@/lib/formato";
import { mejoresPrimero, type JugadaPick } from "@/lib/jugadas";
import { leerFecha, prepararPicks, type Parametros } from "@/lib/pagina";
import { yaEmpezo } from "@/lib/vivo";
import marco from "./marco.module.css";

export const metadata = { title: "Hoy" };

const MAS_JUGADAS = 5;

export default async function Hoy({ searchParams }: { searchParams: Parametros }) {
  const fecha = await leerFecha(searchParams);
  const [estado, jornada] = await Promise.all([intentar(obtenerEstado()), intentar(obtenerJornada(fecha))]);
  if (!jornada.ok) return <FallaApi falla={jornada.falla} que="la jornada" />;
  const { partidos, fechas } = jornada.datos;
  const dias = (
    <header className={marco.dias}>
      <h1>{mayuscula(diaLargo(jornada.datos.fecha))}</h1>
      <SelectorFecha fecha={jornada.datos.fecha} fechas={fechas} ruta="/" />
    </header>
  );
  if (!partidos.length) return <>{dias}<SinPartidos fechas={fechas} fecha={jornada.datos.fecha} /></>;
  return <Contenido jornada={jornada.datos} dias={dias} pie={estado.ok && <EstadoDatos estado={estado.datos} />} />;
}

async function Contenido({ jornada: { fecha, partidos }, dias, pie }: { jornada: Jornada; dias: React.ReactNode; pie: React.ReactNode }) {
  const [respuesta, vivo, tonos] = await Promise.all([intentar(obtenerPicks(fecha)), intentar(obtenerVivo(fecha)), obtenerFichas()]);
  const publicados = respuesta.ok ? mejoresPrimero(respuesta.datos.picks) : [];
  const sinEmpezar = publicados.filter(({ inicio }) => !yaEmpezo(inicio));
  const [seguras, arriesgadas, empezadas, cerradas] = await Promise.all([
    prepararPicks(sinEmpezar.filter(({ tipo }) => tipo !== "arriesgado").slice(0, MAS_JUGADAS + 1)),
    prepararPicks(sinEmpezar.filter(({ tipo }) => tipo === "arriesgado").slice(0, 2)),
    prepararPicks(publicados.filter(({ inicio, tipo, resultado }) => yaEmpezo(inicio) && resultado === "pendiente" && tipo !== "arriesgado")),
    prepararPicks(publicados.filter(({ resultado }) => resultado !== "pendiente")),
  ]);
  const titular = seguras.find(({ jugada }) => jugada);
  const resto = seguras.filter((pick) => pick !== titular).slice(0, MAS_JUGADAS);
  return (
    <div className={marco.marco}>
      <div>
        {dias}
        <Muro partidos={partidos} inicial={vivo.ok ? vivo.datos : null}>
          <SoloEn pantalla="telefono"><div className={`${marco.bloque} ${marco.tras}`}><LasTuyas tonos={tonos} /></div></SoloEn>
        </Muro>
        {titular?.jugada && (
          <section className={marco.junta} aria-labelledby="mejor">
            <h2 id="mejor" className="solo-lector">La mejor de hoy</h2>
            <Explorador principal jugada={titular.jugada} evMinimo={titular.evMinimo} cuotaInicial={titular.pick.cuota} nota={notaDe(titular)} />
          </section>
        )}
        {empezadas.length > 0 && <div className={marco.bloque}><PublicadasEnVivo patas={empezadas.map(guardada)} /></div>}
        {cerradas.length > 0 && (
          <section className={marco.bloque}>
            <h2>Salieron {cerradas.filter(({ pick }) => pick.resultado === "gana").length} de {cerradas.length}</h2>
            <ul>{cerradas.map((pick) => <FilaPick key={pick.pick.id} jugadaPick={pick} />)}</ul>
          </section>
        )}
      </div>
      <div className={marco.lado}>
        <SoloEn pantalla="ancha"><div className={marco.bloque}><LasTuyas tonos={tonos} /></div></SoloEn>
        <section className={marco.bloque}>
          <h2>{titular ? "Más jugadas" : "Jugadas del día"}</h2>
          {publicados.length > 0 && !sinEmpezar.length && <p className="suave">Las de este día ya empezaron. Las del siguiente salen por la mañana.</p>}
          {!respuesta.ok && <FallaApi falla={respuesta.falla} que="los picks" />}
          {respuesta.ok && !publicados.length && <p className="suave">{partidos.every(({ inicio }) => yaEmpezo(inicio)) ? "Ese día no se publicaron jugadas." : "Todavía no hay. Salen por la mañana, después de bajar resultados y lesiones."}</p>}
          <ul>{resto.map((pick) => <FilaPick key={pick.pick.id} jugadaPick={pick} angosta />)}</ul>
          {respuesta.ok && <MasEnPro cantidad={respuesta.datos.bloqueados.valor + respuesta.datos.bloqueados.referencia} que="para hoy" />}
          {publicados.length > 0 && <Link className="boton" data-suave href={`/picks?fecha=${fecha}`}>Ver las {publicados.length} jugadas</Link>}
        </section>
        {arriesgadas.length > 0 && (
          <section className={marco.bloque}>
            <h2>Arriesgadas</h2>
            <p className="suave">Casi nunca salen y a la larga se pierde. Solo por gusto.</p>
            <ul>{arriesgadas.map((pick) => <FilaPick key={pick.pick.id} jugadaPick={pick} angosta />)}</ul>
          </section>
        )}
        <div className={marco.bloque}>{pie}</div>
      </div>
    </div>
  );
}

const guardada = ({ pick: { partidoId, jugador, mercado, lado, linea, inicio, probFinal }, apuesta, enfrentamiento }: JugadaPick): PataGuardada => ({
  pata: { partidoId, jugadorId: jugador?.id ?? null, mercado, lado, linea }, sujeto: jugador?.nombre ?? enfrentamiento, apuesta, enfrentamiento, inicio, prob: probFinal,
});

function notaDe({ pick }: JugadaPick): string {
  if (pick.tipo !== "valor" || pick.cuota === null) return "Hoy nadie paga de más. Tómala solo si tu casa llega a ese precio; no apostar también es buena decisión.";
  return `${pick.casa ? nombreCasa(pick.casa) : "Una casa"} paga ${cuota(pick.cuota)}, la mejor diferencia del día. Confirma que siga así antes de apostar.`;
}

function SinPartidos({ fechas, fecha }: { fechas: string[]; fecha: string }) {
  const proxima = fechas.find((dia) => dia > fecha) ?? fechas.at(-1);
  return (
    <Aviso titulo="No hay partidos este día" accion={proxima && proxima !== fecha && <Link className="boton" href={`/?fecha=${proxima}`}>Ver el {diaLargo(proxima)}</Link>}>
      Elige otra fecha arriba. Mientras tanto puedes revisar jugadores y defensas.
    </Aviso>
  );
}
