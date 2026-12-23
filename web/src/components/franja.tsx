import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { tonoEquipo } from "@/lib/color";
import type { Equipo } from "@/lib/contrato";
import { Cifra } from "./cifra";
import estilos from "./franja.module.css";

export interface DatosFranja {
  visita: Equipo;
  local: Equipo;
  marcador: { local: number; visita: number } | null;
  estado: "programado" | "en_vivo" | "final";
  /** Hora, reloj o "Final". */
  momento: string;
  probLocal: number | null;
  posesion?: "local" | "visita" | null;
}
interface Props extends DatosFranja {
  href?: string;
  grande?: boolean;
  /** Va debajo del reloj cuando la franja es grande. */
  children?: ReactNode;
}

const CABE = 9;

/** Un partido. La línea se para donde está la probabilidad de ganar; al terminar, el ganador se queda con toda la franja. */
export function Franja({ href, grande, children, ...datos }: Props) {
  const { visita, local, marcador, estado, momento, probLocal, posesion } = datos;
  const ganaLocal = marcador !== null && marcador.local > marcador.visita;
  const estilo = { "--visita": tonoEquipo(visita), "--local": tonoEquipo(local), "--gana": tonoEquipo(ganaLocal ? local : visita) } as CSSProperties;
  const bando = (equipo: Equipo, lado: "local" | "visita") => {
    const pierde = estado === "final" && marcador !== null && (lado === "local") !== ganaLocal;
    return (
      <span className={estilos.bando} data-lado={lado}>
        <span className={pierde ? estilos.pierde : undefined}>
          {estado === "en_vivo" && marcador
            ? <><span className={estilos.nombre} translate="no">{equipo.nombre}{posesion === lado && <i className={estilos.posesion} title="Tiene el balón" />}</span><span className={`cartel ${estilos.tanteo}`}><Cifra valor={marcador[lado]} /></span></>
            : <span className={`cartel ${estilos.cartel}`} translate="no">{equipo.nombre}{estado === "final" && marcador && ` ${marcador[lado]}`}</span>}
        </span>
      </span>
    );
  };
  const contenido = (
    <>
      <span className={estilos.cruce}>
        {bando(visita, "visita")}
        <span className={estilos.centro}><span className={estado === "final" ? undefined : estilos.reloj}>{momento}</span>{grande && children}</span>
        {bando(local, "local")}
      </span>
      {estado === "en_vivo" && marcador && <span className="solo-lector">{visita.nombre} {marcador.visita}, {local.nombre} {marcador.local}</span>}
      {estado !== "final" && probLocal !== null && <Tira visita={visita} local={local} probLocal={probLocal} />}
    </>
  );
  const comunes = { className: estilos.franja, style: estilo, "data-estado": estado, "data-grande": grande || undefined };
  return href ? <Link href={href} {...comunes}>{contenido}</Link> : <div {...comunes}>{contenido}</div>;
}

function Tira({ visita, local, probLocal }: { visita: Equipo; local: Equipo; probLocal: number }) {
  // Mientras se juega nada es seguro: ni 0 ni 100.
  const deVisita = Math.max(1, Math.min(99, Math.round((1 - probLocal) * 100)));
  const lado = deVisita > 50 ? "visita" : "local";
  const favorito = lado === "visita" ? visita : local;
  const nombre = favorito.nombre.length > CABE ? favorito.abrev : favorito.nombre;
  return (
    <span className={`${estilos.tira}`} style={{ "--p": deVisita, display: "block" } as CSSProperties}>
      <span className={estilos.lado} />
      <span className={estilos.raya} data-lado={lado}><b>{deVisita === 50 ? "Van parejos" : <><span translate="no">{nombre}</span> gana {Math.max(deVisita, 100 - deVisita)} de 100</>}</b></span>
    </span>
  );
}
