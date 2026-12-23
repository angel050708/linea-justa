import { conSigno, cuota, diaLargo, entero, mayuscula } from "@/lib/formato";
import type { JugadaPick } from "@/lib/jugadas";
import estilos from "./ultimas-cerradas.module.css";

const TRAZO = { gana: "m2 8.5 4 4L14 4", pierde: "m3 3 10 10M13 3 3 13", nula: "M3 8h10", pendiente: "" };
const NOMBRE = { gana: "Salió", pierde: "Falló", nula: "Se devolvió", pendiente: "" };

/** Una por una, las que salieron y las que fallaron. */
export function UltimasCerradas({ dias }: { dias: { fecha: string; picks: JugadaPick[] }[] }) {
  return (
    <section className="seccion">
      <h2>Las últimas, una por una</h2>
      {dias.filter(({ picks }) => picks.length > 0).map(({ fecha, picks }) => (
        <div key={fecha}>
          <h3 className={estilos.dia}>{mayuscula(diaLargo(fecha))}: salieron {picks.filter(({ pick }) => pick.resultado === "gana").length} de {picks.length}</h3>
          <ul className={estilos.lista}>
            {picks.map(({ pick, apuesta, enfrentamiento }) => (
              <li key={pick.id}>
                <span className={pick.resultado === "gana" ? "bien" : pick.resultado === "pierde" ? "mal" : "suave"}>
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d={TRAZO[pick.resultado]} /></svg><span className="solo-lector">{NOMBRE[pick.resultado]}</span>
                </span>
                <span><b>{apuesta}</b><small><span translate="no">{pick.jugador?.nombre ?? enfrentamiento}</span>{pick.valorReal !== null && `, quedó en ${pick.mercado === "handicap" ? conSigno(pick.valorReal, 0) : entero(pick.valorReal)}`}</small></span>
                <span className="cartel">{cuota(pick.cuota ?? pick.cuotaMinima)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
