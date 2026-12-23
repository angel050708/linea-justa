import { Aviso, FallaApi } from "@/components/aviso";
import { Glosario } from "@/components/glosario";
import { ListaPicks } from "@/components/lista-picks";
import { SelectorFecha } from "@/components/selector-fecha";
import { intentar, obtenerJornada, obtenerPicks } from "@/lib/datos";
import { diaLargo } from "@/lib/formato";
import { mejoresPrimero } from "@/lib/jugadas";
import { leerFecha, prepararPicks, type Parametros } from "@/lib/pagina";

export const metadata = { title: "Picks" };

export default async function Picks({ searchParams }: { searchParams: Parametros }) {
  const jornada = await intentar(obtenerJornada(await leerFecha(searchParams)));
  if (!jornada.ok) return <FallaApi falla={jornada.falla} que="los picks" />;
  const { fecha, fechas, partidos } = jornada.datos;
  const respuesta = await intentar(obtenerPicks(fecha));
  const picks = respuesta.ok ? await prepararPicks(mejoresPrimero(respuesta.datos.picks)) : [];
  return (
    <div className="pagina">
      <header className="encabezado">
        <h1>Picks del {diaLargo(fecha)}</h1>
        <SelectorFecha fecha={fecha} fechas={fechas} ruta="/picks" />
      </header>
      {!respuesta.ok && <FallaApi falla={respuesta.falla} que="los picks" />}
      {respuesta.ok && !picks.length && (
        <Aviso titulo={partidos.length ? "Aún no hay picks para este día" : "No hay partidos este día"}>
          {partidos.length ? "Salen cuando corre el modelo, por la mañana. Si ya corrió, ninguna jugada pasó los filtros." : "Elige otra fecha arriba."}
        </Aviso>
      )}
      {respuesta.ok && picks.length > 0 && <ListaPicks picks={picks} tramos={respuesta.datos.tramos} bloqueados={respuesta.datos.bloqueados} />}
      <Glosario terminos={["justa", "minima", "ev"]} />
    </div>
  );
}
