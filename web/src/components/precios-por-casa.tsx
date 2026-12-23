import type { Casa, LineaCuota } from "@/lib/contrato";
import { nombreCasa } from "@/lib/cuotas";
import { cuota as textoCuota, cuotaMinimaTexto, entero, hora } from "@/lib/formato";
import { Balon } from "./cien-puntos";
import estilos from "./precios-por-casa.module.css";

/** Todas las casas para una misma jugada, de la que más paga a la que menos. */
export function PreciosPorCasa({ linea, casas, justa }: { linea: LineaCuota; casas: Casa[]; justa: number | null }) {
  const esBolsa = (id: string) => casas.some((casa) => casa.id === id && casa.tipo === "bolsa");
  return (
    <div className={estilos.precios}>
      <table className="tabla">
        <caption className="solo-lector">Lo que paga cada casa</caption>
        <thead><tr><th scope="col">Casa</th><th scope="col">Paga</th><th scope="col">Al abrir</th><th scope="col">Se puede apostar</th></tr></thead>
        <tbody>
          {linea.precios.map((precio) => {
            const vale = linea.probMercado !== null && precio.cuota >= linea.cuotaMinima;
            return (
              <tr key={precio.casa}>
                <th scope="row"><span className={estilos.casa}><Balon llenado={vale ? 1 : 0} /><span>{nombreCasa(precio.casa, casas)}<small>{esBolsa(precio.casa) ? "bolsa, " : ""}{vale ? "vale la pena" : "paga poco"}</small></span></span></th>
                <td className="num">{textoCuota(precio.cuota)}</td>
                <td className="num">{precio.apertura === null ? "—" : textoCuota(precio.apertura)}</td>
                <td className="num">{precio.disponible === null ? "no lo publica" : `$${entero(precio.disponible)}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="nota">{justa !== null && `Lo justo es ${textoCuota(justa)} y conviene desde ${cuotaMinimaTexto(linea.cuotaMinima)}. `}{linea.precios[0] && `Precios vistos a las ${hora(linea.precios[0].actualizada)}`}</p>
    </div>
  );
}
