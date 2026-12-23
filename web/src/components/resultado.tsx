import { cuota as textoDeCuota, cuotaMinimaTexto, decimal, porcentaje } from "@/lib/formato";
import { fraccionBanca, valorEsperado, type Reparto } from "@/lib/probabilidad";
import estilos from "./explorador.module.css";

interface Props {
  /** Sin precios de mercado con qué comparar. */
  soloModelo: boolean;
  reparto: Reparto;
  justa: number | null;
  minima: number | null;
  textoCuota: string;
  cuota: number | null;
}

export function Resultado({ soloModelo, reparto, justa, minima, textoCuota, cuota }: Props) {
  const veredicto = juzgar(reparto, minima, textoCuota, cuota, soloModelo);
  const devueltas = Math.round(reparto.nula * 100);
  return (
    <div className={estilos.resultado}>
      <dl className={estilos.numeros}>
        <div data-mayor>
          <dt>Gana</dt>
          <dd><b>{Math.round(reparto.gana * 100)}</b> de cada 100{devueltas > 0 && `, ${devueltas} se devuelven`}</dd>
        </div>
        <div><dt>Cuota justa</dt><dd><b>{justa ? textoDeCuota(justa) : "—"}</b></dd></div>
        <div><dt>Cuota mínima</dt><dd><b>{minima ? cuotaMinimaTexto(minima) : "—"}</b></dd></div>
      </dl>
      <output className={estilos.veredicto} data-tono={veredicto.tono}>
        <strong>{veredicto.titulo}</strong> {veredicto.detalle}
      </output>
    </div>
  );
}

type Veredicto = { tono: "si" | "no" | "espera"; titulo: string; detalle: string };

function juzgar(reparto: Reparto, minima: number | null, texto: string, cuota: number | null, soloModelo: boolean): Veredicto {
  if (!texto.trim()) return { tono: "espera", titulo: "Escribe el precio.", detalle: "Te digo si vale la pena con lo que paga tu casa." };
  if (cuota === null || minima === null) return { tono: "espera", titulo: "No entiendo ese precio.", detalle: "Usa decimal, como 1.90, o americana, como −110." };
  const ev = valorEsperado(reparto, cuota);
  const porCien = decimal(Math.abs(ev) * 100);
  if (cuota + 1e-9 >= minima && soloModelo) {
    return { tono: "espera", titulo: "El precio alcanza, pero solo según el modelo.", detalle: "Sin precios del mercado para comparar, no lo tomes como una ventaja." };
  }
  if (cuota + 1e-9 >= minima) {
    return {
      tono: "si", titulo: "Vale la pena.",
      detalle: `A la larga ganarías ${porCien} por cada 100 apostados. Apuesta sugerida: hasta ${porcentaje(fraccionBanca(reparto, cuota), 1)} de tu banca.`,
    };
  }
  if (ev >= 0) return { tono: "no", titulo: "No alcanza.", detalle: `La ventaja es de solo ${porCien} por cada 100. Pide ${cuotaMinimaTexto(minima)} o más.` };
  return { tono: "no", titulo: "No vale la pena.", detalle: `A la larga perderías ${porCien} por cada 100 apostados. Pide ${cuotaMinimaTexto(minima)} o más.` };
}
