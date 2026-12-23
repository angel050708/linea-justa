"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Casa, ParlaySugerido, PataCuota, PeticionSugerencia, Sugerencias, UsoDiario } from "@/lib/contrato";
import { nombreCasa } from "@/lib/cuotas";
import { cuota as textoCuota, porcentaje, plural } from "@/lib/formato";
import { describirApuesta, fichaDe, type Ficha } from "@/lib/jugadas";
import { leerCuota } from "@/lib/probabilidad";
import { Boleta } from "./boleta";
import { useBoleto, type PataGuardada } from "./boleto";
import { enviar } from "./enviar";
import estilos from "./parlay-por-pago.module.css";
import { aFallo, AvisoFallo, Quedan, type Fallo } from "./pro";

const PAGOS = [2, 3, 5, 10];
const [PAGO_MINIMO, PAGO_MAXIMO] = [1.5, 50];
const PATAS = [2, 3, 4, 5, 6, 8];

interface Props {
  titulo: string;
  idea: string;
  fecha: string;
  casas?: Casa[];
  /** Con candidatas solo se usan esas jugadas y esos precios. */
  candidatas?: PataCuota[];
  equipos?: Equipos;
  uso?: UsoDiario;
}
export type Equipos = Record<number, Ficha>;

export function ParlayPorPago({ titulo, idea, fecha, casas = [], candidatas, equipos = {}, uso }: Props) {
  const [pago, setPago] = useState("3");
  const [patasMax, setPatasMax] = useState(4);
  const [casa, setCasa] = useState("");
  const [respuesta, setRespuesta] = useState<Sugerencias | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const navegador = useRouter();
  const [buscando, setBuscando] = useState(false);

  const objetivo = leerCuota(pago);
  const valido = objetivo !== null && objetivo >= PAGO_MINIMO && objetivo <= PAGO_MAXIMO;

  async function buscar() {
    if (!valido) return;
    const peticion: PeticionSugerencia = { fecha, cuotaObjetivo: objetivo, patasMax, casa: casa || null, candidatas: candidatas ?? null };
    setBuscando(true);
    setFallo(null);
    setRespuesta(null);
    try {
      setRespuesta(await enviar<Sugerencias>("/api/parlay/sugerir", peticion));
      navegador.refresh();
    } catch (falla) {
      setFallo(aFallo(falla, "No se pudo armar."));
    } finally {
      setBuscando(false);
    }
  }

  return (
    <section className="seccion" aria-labelledby="titulo-por-pago">
      <div className="encabezado"><h2 id="titulo-por-pago">{titulo}</h2><p className="suave">{idea}</p></div>
      <form className={estilos.formulario} onSubmit={(evento) => { evento.preventDefault(); void buscar(); }}>
        <div className={estilos.pagos} role="group" aria-label="Pago que buscas">
          {PAGOS.map((valor) => <button key={valor} type="button" aria-pressed={objetivo === valor} onClick={() => setPago(String(valor))}>{valor}</button>)}
        </div>
        <label className="etiqueta">Otro pago<input className="campo" type="text" inputMode="decimal" autoComplete="off" value={pago} aria-invalid={!valido || undefined} aria-describedby="ayuda-pago" onChange={(evento) => setPago(evento.target.value)} /></label>
        <label className="etiqueta">Jugadas, como mucho<select className="campo" value={patasMax} onChange={(evento) => setPatasMax(Number(evento.target.value))}>{PATAS.map((cantidad) => <option key={cantidad} value={cantidad}>{cantidad}</option>)}</select></label>
        {casas.length > 0 && <label className="etiqueta">Casa<select className="campo" value={casa} onChange={(evento) => setCasa(evento.target.value)}><option value="">La que más pague</option>{casas.map(({ id, nombre }) => <option key={id} value={id}>Solo {nombre}</option>)}</select></label>}
        <button className="boton" type="submit" disabled={!valido || buscando}>{buscando ? "Buscando…" : "Armarlo"}</button>
        <p id="ayuda-pago" className="nota">{valido ? `Por cada 100 apostados recibirías ${textoCuota(objetivo * 100)} si sale completo.` : `Escribe un pago entre ${PAGO_MINIMO} y ${PAGO_MAXIMO}.`}</p>
      </form>
      <Quedan uso={uso ?? null} />
      <div aria-live="polite" className={estilos.salida}>
        {fallo && <AvisoFallo fallo={fallo} titulo="No se armó." />}
        {respuesta && <Opciones respuesta={respuesta} casas={casas} equipos={equipos} />}
      </div>
    </section>
  );
}

function Opciones({ respuesta: { opciones, mensaje }, casas, equipos }: { respuesta: Sugerencias; casas: Casa[]; equipos: Equipos }) {
  const [todas, setTodas] = useState(false);
  const algunaVale = opciones.some((opcion) => opcion.cuota >= opcion.cuotaMinima);
  const texto = mensaje ?? (opciones.length && !algunaVale ? "Ninguno conviene: todos pagan menos de lo que deberían." : opciones.length ? null : "No hay forma de llegar a ese pago con las jugadas de hoy.");
  return (
    <>
      {texto && <p className={estilos.mensaje}>{texto}{opciones.length > 0 && " Te los muestro para que veas por qué."}</p>}
      {opciones.slice(0, todas ? undefined : 1).map((opcion, i) => <Opcion key={i} titulo={i ? `Opción ${i + 1}` : "El mejor"} opcion={opcion} casas={casas} equipos={equipos} />)}
      {!todas && opciones.length > 1 && <button type="button" className={`boton ${estilos.otras}`} data-suave onClick={() => setTodas(true)}>Ver {opciones.length === 2 ? "otra opción" : `otras ${opciones.length - 1} opciones`}</button>}
    </>
  );
}

function Opcion({ titulo, opcion, casas, equipos }: { titulo: string; opcion: ParlaySugerido; casas: Casa[]; equipos: Equipos }) {
  const navegador = useRouter();
  const { vaciar, agregar } = useBoleto();
  const { patas, cuota, probConjunta, probIndependiente, cuotaMinima, ev, fraccionBanca, casa } = opcion;
  const guardables = patas.map((pata) => aGuardada(pata, equipos));
  const vale = cuota >= cuotaMinima;
  const pasar = () => {
    vaciar();
    guardables.forEach(agregar);
    const boleto = document.getElementById("mi-parlay");
    if (boleto) boleto.scrollIntoView();
    else navegador.push("/parlays#mi-parlay");
  };
  return (
    <Boleta
      titulo={titulo} detalle={`${plural(patas.length, "jugada", "jugadas")}${casa ? `, todas en ${nombreCasa(casa, casas)}` : ""}. Con L\u00a0100 cobras L\u00a0${Math.round(cuota * 100)}.`}
      conjunta={probConjunta} independiente={probIndependiente} justa={1 / probConjunta} minima={cuotaMinima} paga={cuota} ev={ev}
      peldanos={guardables.map(({ pata, sujeto, apuesta, enfrentamiento, prob, equipo }, i) => ({
        clave: JSON.stringify(pata), sujeto, apuesta, detalle: sujeto === enfrentamiento ? undefined : enfrentamiento, prob, equipo, lado: <b className="cartel" style={{ fontSize: "1.5rem" }}>{textoCuota(patas[i]!.cuota)}</b>,
      }))}
    >
      {vale && <p className="suave">Apuesta sugerida: hasta {porcentaje(fraccionBanca, 1)} de tu banca.</p>}
      <button type="button" className="boton" onClick={pasar}>Pasar a tu parlay</button>
    </Boleta>
  );
}

function aGuardada({ partidoId, jugadorId, mercado, lado, linea, jugador, equipoId, enfrentamiento: texto, inicio, prob, cuota }: ParlaySugerido["patas"][number], equipos: Equipos): PataGuardada {
  const [visita = "la visita", local = "el local"] = texto.split(/\s+@\s+/);
  const enfrentamiento = `${visita} en ${local}`;
  return {
    pata: { partidoId, jugadorId, mercado, lado, linea }, sujeto: jugador?.nombre ?? enfrentamiento, apuesta: describirApuesta({ mercado, lado, linea }, { local, visita }), enfrentamiento, inicio, prob, cuota,
    equipo: fichaDe({ jugador, equipoId }, equipos),
  };
}
