import Link from "next/link";
import { Aviso, FallaApi } from "@/components/aviso";
import { CabeceraCuotas } from "@/components/cabecera-cuotas";
import { FilaCuota } from "@/components/fila-cuota";
import { FiltrosCuotas } from "@/components/filtros-cuotas";
import { Glosario } from "@/components/glosario";
import { MasEnPro } from "@/components/pro";
import { SelectorFecha } from "@/components/selector-fecha";
import type { Cuotas } from "@/lib/contrato";
import { POR_PAGINA, direccionCuotas, leerFiltros, parametrosDeCuotas, type FiltrosCuotas as Filtros } from "@/lib/cuotas";
import { intentar, obtenerCuotas, obtenerJornada } from "@/lib/datos";
import { diaLargo, plural } from "@/lib/formato";
import { enfrentamientoDe } from "@/lib/jugadas";
import { prepararCuotas, type Parametros } from "@/lib/pagina";

export const metadata = { title: "Cuotas" };

export default async function PaginaCuotas({ searchParams }: { searchParams: Parametros }) {
  const filtros = leerFiltros(await searchParams);
  const jornada = await intentar(obtenerJornada(filtros.fecha));
  if (!jornada.ok) return <FallaApi falla={jornada.falla} que="las cuotas" />;
  const { fecha, fechas, partidos } = jornada.datos;
  const respuesta = await intentar(obtenerCuotas(parametrosDeCuotas({ ...filtros, fecha })));
  const preparadas = respuesta.ok ? await prepararCuotas(respuesta.datos.lineas) : [];
  const lineas = preparadas.sort((a, b) => Number(a.empezado) - Number(b.empezado));
  return (
    <div className="pagina">
      <CabeceraCuotas titulo="Dónde pagan de más" cuotas={respuesta.ok ? respuesta.datos : null} />
      <section className="seccion">
        <div className="encabezado">
          <h2>Jugadas del {diaLargo(fecha)}</h2>
          <SelectorFecha fecha={fecha} fechas={fechas} ruta="/cuotas" />
        </div>
        {respuesta.ok
          ? (
            <>
              <FiltrosCuotas filtros={filtros} partidos={partidos.map((partido) => ({ id: partido.id, nombre: enfrentamientoDe(partido) }))} casas={respuesta.datos.casas} />
              {lineas.length > 0
                ? (
                  <>
                    <p role="status"><b>{plural(respuesta.datos.total, "jugada", "jugadas")}</b>, de la mejor a la peor.</p>
                    <ul>
                      {lineas.map((una) => {
                        const { partidoId, jugador, mercado, lado, linea } = una.cuota;
                        return <FilaCuota key={[partidoId, jugador?.id, mercado, lado, linea].join(":")} jugadaCuota={una} casas={respuesta.datos.casas} />;
                      })}
                    </ul>
                    <MasEnPro cantidad={respuesta.datos.bloqueadas} que="líneas con precio" />
                    <Paginas filtros={filtros} total={respuesta.datos.total} />
                  </>
                )
                : <SinCuotas filtros={filtros} cuotas={respuesta.datos} />}
            </>
          )
          : <FallaApi falla={respuesta.falla} que="las cuotas" />}
      </section>
      <Glosario terminos={["justa", "minima", "ev"]} />
    </div>
  );
}

function SinCuotas({ filtros, cuotas }: { filtros: Filtros; cuotas: Cuotas }) {
  const tuCasa = <Link className="boton" href="/cuotas/tu-casa">Revisar los precios de tu casa</Link>;
  if (!cuotas.actualizada) {
    return <Aviso titulo="Aún no hay precios para este día" accion={tuCasa}>Las casas los publican el mismo día o la noche anterior. Si tu casa ya los tiene, pégalos y te digo cuáles convienen.</Aviso>;
  }
  if (filtros.cuota || filtros.mercado || filtros.partido || filtros.casa) {
    return <Aviso titulo="Nada con esos filtros" accion={<Link className="boton" href={`/cuotas?fecha=${cuotas.fecha}`}>Quitar los filtros</Link>}>Prueba con otro pago, otro mercado u otra casa.</Aviso>;
  }
  return (
    <Aviso titulo="Ahora mismo el mercado está bien puesto" accion={tuCasa}>
      Ninguna casa de las que vemos paga más de lo que debería. Es lo normal casi todos los días, y no apostar también es una buena decisión. Tu casa puede tener
      precios distintos: pégalos y los comparo. También puedes <Link className="enlace" href={direccionCuotas(filtros, { ventaja: "todo" })}>ver todas las jugadas</Link>, aunque no convengan.
    </Aviso>
  );
}

function Paginas({ filtros, total }: { filtros: Filtros; total: number }) {
  const ultima = Math.ceil(total / POR_PAGINA);
  if (ultima < 2) return null;
  return (
    <nav aria-label="Páginas" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
      {filtros.pagina > 1 && <Link className="boton" data-suave href={direccionCuotas(filtros, { pagina: filtros.pagina - 1 })}>Anteriores</Link>}
      {filtros.pagina < ultima && <Link className="boton" data-suave href={direccionCuotas(filtros, { pagina: filtros.pagina + 1 })}>Siguientes</Link>}
      <span className="suave">Página {filtros.pagina} de {ultima}</span>
    </nav>
  );
}
