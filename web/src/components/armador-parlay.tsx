"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Boleta, EvaluacionParlay, PeticionParlay } from "@/lib/contrato";
import { juzgarParlay } from "@/lib/cuotas";
import { cuota as textoDeCuota, cuotaMinimaTexto, porcentaje } from "@/lib/formato";
import { leerCuota } from "@/lib/probabilidad";
import { yaEmpezo } from "@/lib/vivo";
import estilos from "./armador-parlay.module.css";
import { useBoleto } from "./boleto";
import { Compartir } from "./compartir";
import { enviar } from "./enviar";
import { EscaleraParlay } from "./escalera-parlay";
import { MiasEnVivo } from "./mias-en-vivo";
import { aFallo, AvisoFallo, type Fallo } from "./pro";
import { ProbabilidadConjunta } from "./probabilidad-conjunta";

type Calculo = { clave: string; cuota: number | null; evaluacion?: EvaluacionParlay; error?: string };
const PAUSA_MS = 450;
const CUOTA_MINIMA = 1.01;
const MAXIMO_SEGUIDAS = 8;

/** El parlay de este teléfono. Se calcula solo cada vez que cambia algo. */
export function ArmadorParlay() {
  const { patas, quitar, vaciar } = useBoleto();
  const [textoCuota, setTextoCuota] = useState("");
  const [calculo, setCalculo] = useState<Calculo | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [siguiendo, setSiguiendo] = useState(false);
  const navegador = useRouter();

  const cuota = leerCuota(textoCuota);
  const cuotaIlegible = textoCuota.trim() !== "" && cuota === null;
  // Un precio inventado haría falso el "Paga" de Mis jugadas.
  const faltaPrecio = cuota === null && patas.some((una) => !una.cuota);
  const empezado = patas.some(({ inicio }) => yaEmpezo(inicio));
  const clave = patas.length > 1 && !empezado ? JSON.stringify({ patas: patas.map((una) => una.pata), cuota } satisfies PeticionParlay) : null;
  const vigente = clave !== null && calculo?.clave === clave ? calculo : null;

  useEffect(() => {
    if (clave === null) return;
    let actual = true;
    const espera = setTimeout(async () => {
      const peticion = JSON.parse(clave) as PeticionParlay;
      const resultado = await enviar<EvaluacionParlay>("/api/parlay/evaluar", peticion).then(
        (evaluacion) => ({ evaluacion }),
        (error: unknown) => ({ error: error instanceof Error ? error.message : "No se pudo calcular." }),
      );
      if (actual) setCalculo({ clave, cuota: peticion.cuota, ...resultado });
    }, PAUSA_MS);
    return () => {
      actual = false;
      clearTimeout(espera);
    };
  }, [clave]);

  async function seguir() {
    setFallo(null);
    setSiguiendo(true);
    try {
      await enviar<Boleta>("/api/seguidas", { nombre: null, cuota, jugadas: patas.map((una) => ({ ...una.pata, cuota: Number(Math.max(CUOTA_MINIMA, una.cuota ?? 1 / una.prob).toFixed(4)) })) });
      vaciar();
      navegador.push("/mias");
      navegador.refresh();
    } catch (error) {
      setFallo(aFallo(error, "No se pudo seguir."));
    } finally {
      setSiguiendo(false);
    }
  }

  if (empezado) {
    return (
      <section className={estilos.enVivo} id="mi-parlay" aria-label="Tu parlay">
        <MiasEnVivo titulo="Tu parlay" enlace={false} />
        <button type="button" className="boton" data-suave onClick={vaciar}>Vaciar y armar otro</button>
      </section>
    );
  }
  const evaluacion = vigente?.evaluacion;
  return (
    <section id="mi-parlay" className={estilos.armador} aria-labelledby="titulo-mi-parlay">
      <div className={estilos.titulo}>
        <h2 id="titulo-mi-parlay">Tu parlay</h2>
        {patas.length > 0 && <button type="button" className={estilos.enlace} onClick={vaciar}>Vaciar</button>}
      </div>
      {patas.length === 0 && <p>Está vacío. Toca el precio de una jugada para meterla aquí. <Link href="/picks">Ver las de hoy</Link></p>}
      {patas.length > 0 && (
        <EscaleraParlay
          conjunta={evaluacion?.probConjunta ?? null}
          peldanos={patas.map((una) => ({
            clave: JSON.stringify(una.pata), sujeto: una.sujeto, apuesta: una.apuesta, detalle: una.sujeto === una.enfrentamiento ? undefined : una.enfrentamiento, prob: una.prob, equipo: una.equipo,
            lado: (
              <button type="button" className={estilos.quitar} onClick={() => quitar(una.pata)} aria-label={`Quitar ${una.apuesta} de ${una.sujeto}`}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" /></svg>
              </button>
            ),
          }))}
        />
      )}
      {patas.length === 1 && <p>Agrega otra para armar un parlay, o síguela así.</p>}
      {patas.length > 0 && (
        <>
          <label className={estilos.pago}>
            <span>¿Cuánto te pagan?</span>
            <input type="text" inputMode="decimal" autoComplete="off" placeholder="6.50 o +550" value={textoCuota} onChange={(evento) => setTextoCuota(evento.target.value)} aria-invalid={cuotaIlegible} />
          </label>
          {cuotaIlegible && <p>Usa decimal, como 6.50, o americana, como +550.</p>}
          {patas.length <= MAXIMO_SEGUIDAS && <button type="button" className={estilos.seguir} onClick={seguir} disabled={siguiendo || faltaPrecio || cuotaIlegible}>{siguiendo ? "Guardando…" : "Seguir en vivo"}</button>}
          {faltaPrecio && !cuotaIlegible && <p>Escribe cuánto te pagan para seguirla.</p>}
        </>
      )}
      {fallo && <AvisoFallo fallo={fallo} titulo="No se guardó." />}
      {patas.length > 1 && (
        <>
          <div className={estilos.salida} aria-live="polite">
            {vigente?.error && <p role="alert">{vigente.error}</p>}
            {evaluacion && <ProbabilidadConjunta conjunta={evaluacion.probConjunta} independiente={evaluacion.probIndependiente} minima={evaluacion.cuotaMinima} paga={vigente.cuota} />}
            {!vigente && <p className={estilos.pendiente}>Calculando…</p>}
          </div>
          {evaluacion && <Veredicto evaluacion={evaluacion} cuota={vigente.cuota} />}
          {evaluacion && (
            <Compartir tarjeta={{ tipo: "parlay", patas: patas.map(({ sujeto, apuesta, equipo }) => ({ sujeto, apuesta, tono: equipo?.tono })), prob: evaluacion.probConjunta, paga: vigente.cuota, minima: evaluacion.cuotaMinima }} />
          )}
        </>
      )}
    </section>
  );
}

function Veredicto({ evaluacion: { cuotaJusta, cuotaMinima, ev, fraccionBanca }, cuota }: { evaluacion: EvaluacionParlay; cuota: number | null }) {
  if (cuota === null || ev === null) return <p className={estilos.veredicto}>Lo justo es <b>{textoDeCuota(cuotaJusta)}</b>. Tómalo si te pagan <b>{cuotaMinimaTexto(cuotaMinima)}</b> o más.</p>;
  const { vale, titulo, detalle } = juzgarParlay({ paga: cuota, justa: cuotaJusta, minima: cuotaMinima, ev });
  return (
    <p className={estilos.veredicto} data-vale={vale || undefined}>
      <strong>{titulo}</strong> {detalle}{vale && ` Apuesta sugerida: hasta ${porcentaje(fraccionBanca ?? 0, 1)} de tu banca.`}
    </p>
  );
}
