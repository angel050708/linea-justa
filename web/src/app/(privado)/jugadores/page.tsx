import Link from "next/link";
import type { CSSProperties } from "react";
import { Aviso, FallaApi } from "@/components/aviso";
import { BuscadorJugadores } from "@/components/buscador-jugadores";
import { tonoEquipo } from "@/lib/color";
import { intentar, obtenerEquipos, obtenerLideres } from "@/lib/datos";
import { CORTO_ESTADISTICA, ESTADISTICAS, NOMBRE_ESTADISTICA, esEstadistica } from "@/lib/etiquetas";
import { decimal, plural } from "@/lib/formato";
import type { Parametros } from "@/lib/pagina";
import estilos from "./jugadores.module.css";

export const metadata = { title: "Jugadores" };

export default async function Jugadores({ searchParams }: { searchParams: Parametros }) {
  const pedida = (await searchParams).estadistica;
  const estadistica = esEstadistica(pedida) ? pedida : "pts";
  const [lideres, equipos] = await Promise.all([intentar(obtenerLideres(estadistica)), obtenerEquipos()]);
  return (
    <div className="pagina">
      <header className="encabezado">
        <h1>Jugadores</h1>
        <BuscadorJugadores siglas={Object.fromEntries([...equipos].map(([id, equipo]) => [id, equipo.abrev]))} />
      </header>
      <section className="seccion">
        <h2>{estadistica === "tov" ? "Los que más pierden el balón" : `Más ${NOMBRE_ESTADISTICA[estadistica]} por partido`}</h2>
        <nav className="opciones" aria-label="Estadística">
          {ESTADISTICAS.map((clave) => <Link key={clave} href={`/jugadores?estadistica=${clave}`} scroll={false} aria-current={clave === estadistica ? "true" : undefined}>{CORTO_ESTADISTICA[clave]}</Link>)}
        </nav>
        {!lideres.ok && <FallaApi falla={lideres.falla} que="los líderes" />}
        {lideres.ok && !lideres.datos.filas.length && <Aviso titulo="Aún no hay líderes">Aparecen cuando la temporada tiene partidos cargados.</Aviso>}
        {lideres.ok && lideres.datos.filas.length > 0 && (
          <ol className={estilos.carrera} aria-label={`Líderes en ${NOMBRE_ESTADISTICA[estadistica]}`}>
            {lideres.datos.filas.map(({ jugador, valor, porMinuto36, juegos }) => {
              const equipo = equipos.get(jugador.equipoId);
              const nombre = <><b translate="no">{jugador.nombre}</b><small translate="no">{equipo?.abrev}</small></>;
              return (
                <li key={jugador.id}>
                  <Link href={`/jugadores/${jugador.id}`} style={{ "--tono": equipo ? tonoEquipo(equipo) : undefined, "--largo": (valor / lideres.datos.filas[0]!.valor) * 100 } as CSSProperties}>
                    {/* El nombre va dos veces: negro sobre el fondo y blanco recortado por la barra, para leerse aunque la barra sea corta. */}
                    <span className={estilos.pista}><span className={estilos.nombre}>{nombre}</span><span className={estilos.barra} aria-hidden="true"><span className={estilos.nombre}>{nombre}</span></span></span>
                    <span className={estilos.valor}><b>{decimal(valor)}</b><small>{decimal(porMinuto36)} por 36 min, {plural(juegos, "juego", "juegos")}</small></span>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
