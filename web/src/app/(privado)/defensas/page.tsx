import Link from "next/link";
import { FallaApi } from "@/components/aviso";
import { RankingDefensas } from "@/components/ranking-defensas";
import { intentar, obtenerDefensa, obtenerJornada } from "@/lib/datos";
import type { Parametros } from "@/lib/pagina";

export const metadata = { title: "Defensas" };

const VENTANAS = [["temporada", "Toda la temporada"], ["15", "Últimos 15 juegos"]] as const;

export default async function Defensas({ searchParams }: { searchParams: Parametros }) {
  const ventana = (await searchParams).ventana === "15" ? "15" : "temporada";
  const [tabla, jornada] = await Promise.all([intentar(obtenerDefensa(ventana)), intentar(obtenerJornada())]);
  const hoy = Object.fromEntries((jornada.ok ? jornada.datos.partidos : []).flatMap(({ local, visita }) => [[local.id, visita.nombre], [visita.id, local.nombre]]));
  return (
    <div className="pagina">
      <header className="encabezado">
        <h1>Defensas</h1>
        <p className="suave">La línea es el promedio de la liga. A la derecha, conceden más; a la izquierda, menos.</p>
        <nav className="opciones" aria-label="Periodo">
          {VENTANAS.map(([clave, nombre]) => <Link key={clave} href={`/defensas?ventana=${clave}`} scroll={false} aria-current={clave === ventana ? "true" : undefined}>{nombre}</Link>)}
        </nav>
      </header>
      {tabla.ok ? <RankingDefensas tabla={tabla.datos} hoy={hoy} /> : <FallaApi falla={tabla.falla} que="las defensas" />}
    </div>
  );
}
