import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Aviso, FallaApi } from "@/components/aviso";
import { ComparacionEquipos } from "@/components/comparacion-equipos";
import { DefensaPorPosicion } from "@/components/defensa-por-posicion";
import { EscaleraPrecios } from "@/components/escalera-precios";
import { Escenario } from "@/components/escenario";
import { EsperarInicio } from "@/components/esperar-inicio";
import { FilaPick } from "@/components/fila-pick";
import { ListaLesiones } from "@/components/lista-lesiones";
import { MarcadorPartido } from "@/components/marcador-partido";
import { PartidoEnVivo } from "@/components/partido-vivo";
import { MasEnPro } from "@/components/pro";
import { ProyeccionesPartido } from "@/components/proyecciones-partido";
import { intentar, obtenerCuotasCompletas, obtenerPartido, obtenerPartidoVivo } from "@/lib/datos";
import { esquemaId } from "@/lib/esquemas";
import { enfrentamientoDe, mejoresPrimero, prepararPick } from "@/lib/jugadas";
import { jugadoresDelPartido } from "@/lib/plantel";

interface Props {
  params: Promise<{ id: string }>;
}

async function cargar(params: Props["params"]) {
  const id = esquemaId.safeParse((await params).id);
  if (!id.success) notFound();
  const partido = await intentar(obtenerPartido(id.data));
  if (!partido.ok && partido.falla === "no_encontrado") notFound();
  return partido;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const partido = await cargar(params);
  return { title: partido.ok ? enfrentamientoDe(partido.datos) : "Partido" };
}

export default async function Partido({ params }: Props) {
  const intento = await cargar(params);
  if (!intento.ok) return <FallaApi falla={intento.falla} que="el partido" />;
  const partido = intento.datos;
  const { local, visita, equipos, lesiones, proyecciones, proyeccion } = partido;
  const picks = mejoresPrimero(partido.picks).map((pick) => prepararPick(pick, partido));
  const cuotas = partido.estado === "programado" ? await intentar(obtenerCuotasCompletas({ partidoId: String(partido.id) })) : null;
  const empezado = partido.estado !== "programado";
  const vivo = empezado ? await intentar(obtenerPartidoVivo(partido.id)) : null;
  const porEmpezar = vivo?.ok === true && vivo.datos.estado === "programado";
  const conPrecios = cuotas?.ok && cuotas.datos.lineas.length > 0;
  const conEscenario = proyeccion !== null && partido.estado === "programado";
  const lados = [{ equipo: visita, perfil: equipos.visita, rival: local }, { equipo: local, perfil: equipos.local, rival: visita }];
  const secciones: [id: string, nombre: string][] = [
    ...(picks.length ? [["picks", "Picks"] as [string, string]] : []),
    ...(conPrecios ? [["precios", "Precios"] as [string, string]] : []),
    ...(conEscenario ? [["escenario", "¿Y si no juega?"] as [string, string]] : []),
    ...(proyecciones.length ? [["proyecciones", "Proyecciones"] as [string, string]] : []),
    ["lesiones", "Lesiones"], ["equipos", "Equipos"], ["defensas", "Defensas"],
  ];
  const previa = (
    <>
      {!proyeccion && <Aviso titulo="Este partido aún no tiene proyección">Aparece cuando corre el modelo, el mismo día del partido. Abajo ya puedes ver cómo llegan los equipos.</Aviso>}
      {picks.length > 0 && (
        <section className="seccion" id="picks">
          <h2>Picks de este partido</h2>
          <ul>{picks.map((pick) => <FilaPick key={pick.pick.id} jugadaPick={pick} />)}</ul>
        </section>
      )}
      {conPrecios && (
        <section className="seccion" id="precios">
          <h2>Lo que pagan las casas</h2>
          <MasEnPro cantidad={cuotas.datos.bloqueadas} que="precios de este partido" />
          <EscaleraPrecios lineas={cuotas.datos.lineas} casas={cuotas.datos.casas} rivales={{ [partido.id]: { local: local.abrev, visita: visita.abrev } }} />
        </section>
      )}
      {proyeccion && conEscenario && (
        <Escenario partidoId={partido.id} antes={proyeccion} proyecciones={proyecciones} jugadores={jugadoresDelPartido(proyecciones, lesiones)} equipos={[visita, local]} />
      )}
      {proyecciones.length > 0 && <ProyeccionesPartido proyecciones={proyecciones} equipos={[visita, local]} inicio={partido.inicio} enfrentamiento={enfrentamientoDe(partido)} />}
      <section className="seccion" id="lesiones">
        <h2>Lesiones y dudas</h2>
        <ListaLesiones lesiones={lesiones} equipos={[visita, local]} />
      </section>
      <section className="seccion" id="equipos">
        <h2>Cómo llegan</h2>
        <ComparacionEquipos lados={lados} />
      </section>
      <section className="seccion" id="defensas">
        <div className="encabezado">
          <h2>Qué concede cada defensa</h2>
          <p className="suave">Comparado con la media de la liga. Más alto significa que esa posición suele producir más contra ellos.</p>
        </div>
        <DefensaPorPosicion lados={lados} />
      </section>
    </>
  );
  if (!empezado || porEmpezar) {
    return (
      <>
        {porEmpezar && <EsperarInicio partidoId={partido.id} />}
        <MarcadorPartido partido={partido} />
        <div className="pagina">
          <nav className="opciones" aria-label="En esta página">{secciones.map(([id, nombre]) => <a key={id} href={`#${id}`}>{nombre}</a>)}</nav>
          {previa}
        </div>
      </>
    );
  }
  return (
    <>
      {vivo?.ok && <PartidoEnVivo inicial={vivo.datos} />}
      <div className="pagina">
        <details>
          <summary className="boton" data-suave>Lo que se esperaba antes del partido</summary>
          <div className="pagina" style={{ paddingInline: 0 }}>
            <MarcadorPartido partido={partido} conFranja={!vivo?.ok} />
            {previa}
          </div>
        </details>
      </div>
    </>
  );
}
