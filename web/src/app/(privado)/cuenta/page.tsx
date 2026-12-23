import Link from "next/link";
import { FallaApi } from "@/components/aviso";
import { AjustesCuenta } from "@/components/ajustes-cuenta";
import { intentar, obtenerCuenta } from "@/lib/datos";
import type { UsoDiario } from "@/lib/contrato";
import { entorno } from "@/lib/entorno";
import { fechaHora } from "@/lib/formato";
import { REPOSITORIO } from "@/lib/repositorio";
import marco from "../marco.module.css";
import estilos from "./cuenta.module.css";

export const metadata = { title: "Tu cuenta" };

/** docs/producto.md. Los límites los aplica la API; esto solo los cuenta. */
const PLANES: [que: string, gratis: string, pro: string][] = [
  ["Marcadores, jugadores y defensas en vivo", "Todo", "Todo"],
  ["Aciertos y pérdidas", "Todo", "Todo"],
  ["Jugadas con valor", "1 al día", "Todas"],
  ["De referencia, para comparar con tu casa", "2 al día", "Todas"],
  ["Arriesgadas", "1 al día", "Todas"],
  ["Parlays ya armados", "El que paga 2", "Todos"],
  ["Precios entre casas", "5 líneas", "Todos, con movimiento"],
  ["Revisar los precios de tu casa", "3 al día", "Sin límite"],
  ["Quiero uno que pague…", "2 al día", "Sin límite"],
  ["¿Y si no juega?", "1 al día", "Sin límite"],
  ["Seguir jugadas en vivo", "3 a la vez, 10 al día", "Sin límite"],
  ["Probabilidad mientras juegan", "No", "Sí"],
];
const USOS: Record<UsoDiario["funcion"], string> = { tu_casa: "Tu casa", sugerir: "Uno que pague…", escenario: "¿Y si no juega?", seguir: "Jugadas que empezaste a seguir" };

/** Lo que ve quien llega a la demo pública, donde no hay cuentas. */
function SobreLaDemo() {
  return (
    <div className="pagina">
      <h1>Estás en la demo</h1>
      <p>Los equipos son los de la NBA, pero los jugadores, los marcadores y las cuotas son inventados. Puedes tocar todo: armar un parlay, seguirlo en vivo o pegar los precios de una casa.</p>
      <p>La versión real corre aparte, es privada y usa datos de cada día. Lo que sigas aquí solo lo ves tú y se borra solo.</p>
      <p><a className="boton" href={REPOSITORIO}>Ver el código en GitHub</a></p>
    </div>
  );
}

export default async function PaginaCuenta() {
  if (entorno().demoPublica) return <SobreLaDemo />;
  const cuenta = await intentar(obtenerCuenta());
  if (!cuenta.ok) return <FallaApi falla={cuenta.falla} que="tu cuenta" />;
  const { usuario, usoHoy } = cuenta.datos;
  const pro = usuario.plan === "pro";
  return (
    <div className={marco.marco}>
      <div className={marco.bloque}>
        <h1>{pro ? "Tienes Pro" : "Tienes el plan gratis"}</h1>
        <p className="suave">{usuario.rol === "dueno" ? "Es tu casa: todo abierto y sin vencimiento." : pro && usuario.proHasta ? `Hasta el ${fechaHora(usuario.proHasta)}. No se renueva solo.` : "Pro quita los límites. No hace que las jugadas salgan más: las probabilidades son las mismas para todos."}</p>
        {!pro && <p>Se paga por transferencia y se activa a mano. Escríbele a quien te dio la invitación y dile tu usuario: <b translate="no">{usuario.usuario}</b>.</p>}
        <table className={estilos.planes}>
          <caption className="solo-lector">Qué incluye cada plan</caption>
          <thead><tr><th scope="col"><span className="solo-lector">Qué incluye</span></th><th scope="col">Gratis</th><th scope="col">Pro</th></tr></thead>
          <tbody>{PLANES.map(([que, gratis, conPro]) => <tr key={que}><th scope="row">{que}</th><td>{gratis}</td><td>{conPro}</td></tr>)}</tbody>
        </table>
      </div>
      <div className={marco.lado}>
        <section className={marco.bloque}>
          <h2 translate="no">{usuario.nombre}</h2>
          <p className="suave">Usuario <b translate="no">{usuario.usuario}</b>{usuario.correo && <>, <span translate="no">{usuario.correo}</span></>}</p>
          {usuario.rol === "dueno" && <Link className="boton" href="/administracion">Administrar personas</Link>}
          <form action="/api/sesion/cerrar" method="post"><button className="boton" data-suave type="submit">Salir</button></form>
        </section>
        {!pro && (
          <section className={marco.bloque}>
            <h2>Hoy has usado</h2>
            <ul className={estilos.usos}>{usoHoy.map(({ funcion, usados, limite }) => <li key={funcion}><span>{USOS[funcion]}</span><b>{usados}{limite !== null && ` de ${limite}`}</b></li>)}</ul>
          </section>
        )}
        <section className={marco.bloque}><h2>Ajustes</h2><AjustesCuenta esDueno={usuario.rol === "dueno"} /></section>
      </div>
    </div>
  );
}
