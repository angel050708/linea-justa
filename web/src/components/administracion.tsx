"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Invitacion, Personas } from "@/lib/contrato";
import { fechaHora, plural } from "@/lib/formato";
import estilos from "./administracion.module.css";
import { enviar } from "./enviar";

type Persona = Personas["personas"][number];
interface Props {
  buscar: string;
  personas: Persona[];
  invitaciones: Invitacion[];
  origen: string;
}

export function Administracion({ buscar, personas, invitaciones, origen }: Props) {
  const navegador = useRouter();
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function hacer(ruta: string, cuerpo: unknown, listo: string) {
    setOcupado(true);
    setAviso(null);
    try {
      await enviar(`/api/admin/${ruta}`, cuerpo);
      setAviso({ texto: listo });
      navegador.refresh();
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : "No se pudo.", mal: true });
    } finally {
      setOcupado(false);
    }
  }
  const alEnviar = (accion: (datos: FormData) => void) => (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    accion(new FormData(evento.currentTarget));
  };

  return (
    <>
      <p role={aviso?.mal ? "alert" : "status"} className={aviso?.mal ? "mal" : "bien"}>{aviso?.texto}</p>
      <section className="seccion">
        <h2>Invitar</h2>
        <form className={estilos.fila} onSubmit={alEnviar((datos) => hacer("invitaciones", { usos: Number(datos.get("usos")), diasPro: Number(datos.get("diasPro")), vence: null }, "Invitación creada. Copia el enlace y mándalo."))}>
          <label className="etiqueta">Para cuántas personas<input className="campo" type="number" name="usos" min={1} max={500} defaultValue={1} required /></label>
          <label className="etiqueta">Días de Pro de regalo<input className="campo" type="number" name="diasPro" min={0} max={90} defaultValue={0} required /></label>
          <button className="boton" type="submit" disabled={ocupado}>Crear invitación</button>
        </form>
        <ul className={estilos.lista}>
          {invitaciones.map(({ codigo, usos, usados, diasPro }) => (
            <li key={codigo}>
              <span><b>{usados} de {usos} usadas</b><small>{diasPro ? `Regala ${plural(diasPro, "día", "días")} de Pro` : "Plan gratis"}</small></span>
              {usados < usos && <button type="button" className="boton" data-suave onClick={() => navigator.clipboard.writeText(`${origen}/registrarse?invitacion=${codigo}`).then(() => setAviso({ texto: "Enlace copiado." }), () => setAviso({ texto: `${origen}/registrarse?invitacion=${codigo}` }))}>Copiar enlace</button>}
            </li>
          ))}
        </ul>
      </section>
      <section className="seccion">
        <h2>Personas</h2>
        <form className={estilos.fila} action="/administracion" method="get">
          <label className="etiqueta">Buscar<input className="campo" type="search" name="buscar" defaultValue={buscar} maxLength={60} /></label>
          <button className="boton" data-suave type="submit">Buscar</button>
        </form>
        <ul className={estilos.lista}>
          {personas.map((persona) => (
            <li key={persona.id}>
              <span>
                <b translate="no">{persona.nombre}</b>
                <small><span translate="no">{persona.usuario}</span>. {persona.rol === "dueno" ? "Dueño" : persona.plan === "pro" && persona.proHasta ? `Pro hasta el ${fechaHora(persona.proHasta)}` : "Gratis"}{persona.suspendida && ". Suspendida"}{persona.ultimaVisita && `. Última visita: ${fechaHora(persona.ultimaVisita)}`}</small>
              </span>
              {persona.rol !== "dueno" && (
                <span className={estilos.acciones}>
                  <form onSubmit={alEnviar((datos) => hacer("pro", { usuarioId: persona.id, dias: Number(datos.get("dias")), referencia: String(datos.get("referencia") ?? "").trim() || null }, `${persona.nombre} ya tiene Pro.`))}>
                    <label><span className="solo-lector">Días de Pro para {persona.nombre}</span><input className="campo" type="number" name="dias" min={1} max={400} defaultValue={30} required /></label>
                    <label><span className="solo-lector">Referencia del pago de {persona.nombre}</span><input className="campo" name="referencia" maxLength={100} placeholder="N.º de transferencia" /></label>
                    <button className="boton" type="submit" disabled={ocupado}>Dar Pro</button>
                  </form>
                  <button type="button" className="boton" data-suave disabled={ocupado} onClick={() => hacer("suspender", { usuarioId: persona.id, suspendida: !persona.suspendida }, persona.suspendida ? `${persona.nombre} puede entrar otra vez.` : `${persona.nombre} ya no puede entrar.`)}>{persona.suspendida ? "Reactivar" : "Suspender"}</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
