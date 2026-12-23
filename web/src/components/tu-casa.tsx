"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { LineaPropia, LineasEvaluadas, UsoDiario } from "@/lib/contrato";
import { juzgarCuota } from "@/lib/cuotas";
import { cuota as textoCuota, cuotaMinimaTexto, plural } from "@/lib/formato";
import { describirApuesta, fichaDe } from "@/lib/jugadas";
import { yaEmpezo } from "@/lib/vivo";
import { BotonPrecio } from "./boton-precio";
import { enviar } from "./enviar";
import { Ficha } from "./ficha";
import filas from "./fila-pick.module.css";
import { Medida } from "./medida";
import { ParlayPorPago, type Equipos } from "./parlay-por-pago";
import { aFallo, AvisoFallo, Quedan, type Fallo } from "./pro";
import { useTextoGuardado } from "./texto-guardado";
import estilos from "./tu-casa.module.css";
import { Veredicto } from "./veredicto";

const MAXIMO_TEXTO = 8_000;
const MAXIMO_RENGLONES = 120;

interface Props {
  fecha: string;
  dia: string;
  ejemplo: string;
  /** Hora de cada partido: la respuesta de la API no la trae. */
  inicios: Record<number, string>;
  equipos: Equipos;
  usos: UsoDiario[];
}

export function TuCasa({ fecha, dia, ejemplo, inicios, equipos, usos }: Props) {
  const [texto, setTexto] = useTextoGuardado("linea-justa:tu-casa");
  const [respuesta, setRespuesta] = useState<{ texto: string; datos: LineasEvaluadas } | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const navegador = useRouter();
  const [revisando, setRevisando] = useState(false);
  const renglones = texto.split("\n").filter((renglon) => renglon.trim()).length;
  const demasiados = renglones > MAXIMO_RENGLONES;

  async function revisar() {
    setRevisando(true);
    setFallo(null);
    try {
      const limpio = texto.split("\n").map((renglon) => renglon.trim()).filter(Boolean).join("\n");
      setRespuesta({ texto, datos: await enviar<LineasEvaluadas>("/api/lineas/evaluar", { fecha, texto: limpio }) });
      navegador.refresh();
    } catch (falla) {
      setFallo(aFallo(falla, "No se pudo revisar."));
    } finally {
      setRevisando(false);
    }
  }
  const cambiar = (nuevo: string) => {
    setTexto(nuevo);
    setFallo(null);
  };

  return (
    <>
      <section className="seccion" aria-labelledby="titulo-tu-casa">
        <div className="encabezado">
          <h2 id="titulo-tu-casa">Pega los precios de tu casa</h2>
          <p className="suave" style={{ maxWidth: "64ch" }}>Una jugada por renglón: jugador o equipo, más o menos, la línea, qué cuenta y cuánto paga. Se comparan con los partidos del {dia}.</p>
        </div>
        <form className={estilos.formulario} onSubmit={(evento) => { evento.preventDefault(); void revisar(); }}>
          <label className="etiqueta">
            Jugadas y precios
            <textarea className={`campo ${estilos.texto}`} rows={7} maxLength={MAXIMO_TEXTO} spellCheck={false} autoComplete="off" translate="no" value={texto} onChange={(evento) => cambiar(evento.target.value)} aria-describedby="ayuda-tu-casa" aria-invalid={demasiados || undefined} />
          </label>
          <p id="ayuda-tu-casa" className="nota">{demasiados ? `Son ${renglones} renglones y caben ${MAXIMO_RENGLONES}. Quita algunos.` : "El texto se queda en este navegador. Al revisarlo se envía para calcular, pero no se guarda."}</p>
          <div className={estilos.acciones}>
            <button type="submit" className="boton" disabled={!renglones || demasiados || revisando}>{revisando ? "Revisando…" : renglones ? `Revisar ${plural(renglones, "jugada", "jugadas")}` : "Revisar"}</button>
            {ejemplo && !texto && <button type="button" className="boton" data-suave onClick={() => cambiar(ejemplo)}>Cargar un ejemplo</button>}
            {texto && <button type="button" className="boton" data-suave onClick={() => { cambiar(""); setRespuesta(null); }}>Borrar el texto</button>}
          </div>
        </form>
        <Quedan uso={usos.find(({ funcion }) => funcion === "tu_casa") ?? null} />
      </section>
      <div aria-live="polite" className={estilos.salida}>
        {fallo && <AvisoFallo fallo={fallo} titulo="No se revisó." />}
        {respuesta && respuesta.texto !== texto && <p className="suave">Cambiaste el texto. Toca “Revisar” para ver los resultados nuevos.</p>}
        {respuesta && <Resultados datos={respuesta.datos} inicios={inicios} equipos={equipos} />}
      </div>
      {respuesta && respuesta.datos.lineas.length > 1 && (
        <ParlayPorPago key={respuesta.texto} titulo="Armar parlay con estas" idea="Usa solo las jugadas y los precios que pegaste." fecha={fecha} equipos={equipos} uso={usos.find(({ funcion }) => funcion === "sugerir")} candidatas={respuesta.datos.lineas.map(({ partidoId, jugador, mercado, lado, linea, cuota }) => ({ partidoId, jugadorId: jugador?.id ?? null, mercado, lado, linea, cuota }))} />
      )}
    </>
  );
}

function Resultados({ datos: { lineas, noReconocidas }, inicios, equipos }: { datos: LineasEvaluadas } & Pick<Props, "inicios" | "equipos">) {
  const buenas = lineas.filter((una) => juzgarCuota(una) === "vale").length;
  return (
    <>
      {lineas.length > 0 && (
        <section className="seccion">
          <h2>{buenas ? `${plural(buenas, "vale", "valen")} la pena de ${lineas.length}` : lineas.length === 1 ? "Esa no vale la pena a ese precio" : `Ninguna de las ${lineas.length} vale la pena a esos precios`}</h2>
          <ul>{[...lineas].sort((a, b) => b.ev - a.ev).map((una, i) => <Linea key={i} linea={una} inicio={inicios[una.partidoId]} equipos={equipos} />)}</ul>
        </section>
      )}
      {noReconocidas.length > 0 && (
        <section className="seccion">
          <div className="encabezado"><h2>{plural(noReconocidas.length, "renglón que no entendí", "renglones que no entendí")}</h2><p className="suave">Corrige el texto arriba y vuelve a revisar.</p></div>
          <ul className={estilos.dudas}>{noReconocidas.map(({ texto, motivo }, i) => <li key={i}><q translate="no">{texto}</q><span>{motivo}</span></li>)}</ul>
        </section>
      )}
    </>
  );
}

function Linea({ linea, inicio, equipos }: { linea: LineaPropia; inicio: string | undefined; equipos: Equipos }) {
  const [visita = "la visita", local = "el local"] = linea.enfrentamiento.split(/\s+@\s+/);
  const apuesta = describirApuesta(linea, { local, visita });
  const enfrentamiento = `${visita} en ${local}`;
  const sujeto = linea.jugador?.nombre ?? enfrentamiento;
  const equipo = fichaDe(linea, equipos);
  const { partidoId, mercado, lado } = linea;
  const veredicto = juzgarCuota(linea);
  return (
    <li className={filas.fila}>
      <div className={filas.resumen}>
        <Ficha equipo={equipo} sinEquipo="NBA" />
        <span className={filas.jugada}><span className={filas.sujeto} translate="no">{sujeto}</span><span className={filas.apuesta}>{apuesta}</span><span className={filas.contexto}>{enfrentamiento}</span></span>
        <span className={filas.probabilidad}>
          <Medida lleno={linea.probFinal * 100} linea={100 / linea.cuota} tono={equipo?.tono} />
          <span><span>Sale {Math.round(linea.probFinal * 100)} de 100</span><span><Veredicto tipo={veredicto} />{veredicto !== "vale" && `: pide ${cuotaMinimaTexto(linea.cuotaMinima)}`}</span></span>
          {linea.probMercado === null && <small className="suave">Solo según el modelo: nadie más publica precio.</small>}
        </span>
      </div>
      <BotonPrecio
        cerrada={!inicio || yaEmpezo(inicio)} precio={textoCuota(linea.cuota)}
        pata={{ pata: { partidoId, jugadorId: linea.jugador?.id ?? null, mercado, lado, linea: linea.linea }, sujeto, apuesta, enfrentamiento, inicio: inicio ?? "", prob: linea.probFinal, cuota: linea.cuota, equipo }}
      />
    </li>
  );
}
