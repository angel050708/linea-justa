import Link from "next/link";
import { notFound } from "next/navigation";
import { Administracion } from "@/components/administracion";
import { FallaApi } from "@/components/aviso";
import { intentar, obtenerCuenta, obtenerInvitaciones, obtenerPersonas } from "@/lib/datos";
import { entorno } from "@/lib/entorno";
import type { Parametros } from "@/lib/pagina";

export const metadata = { title: "Administrar" };

const POR_PAGINA = 50;

export default async function PaginaAdministracion({ searchParams }: { searchParams: Parametros }) {
  const cuenta = await intentar(obtenerCuenta());
  if (!cuenta.ok || cuenta.datos.usuario.rol !== "dueno") notFound();
  const { buscar: pedido, pagina: numero } = await searchParams;
  const buscar = typeof pedido === "string" ? pedido.slice(0, 60) : "";
  const pagina = Math.min(1000, Math.max(1, Math.trunc(Number(numero)) || 1));
  const [personas, invitaciones] = await Promise.all([intentar(obtenerPersonas(buscar, (pagina - 1) * POR_PAGINA)), intentar(obtenerInvitaciones())]);
  if (!personas.ok) return <FallaApi falla={personas.falla} que="las personas" />;
  const direccion = (otra: number) => `/administracion?${new URLSearchParams({ ...(buscar && { buscar }), pagina: String(otra) })}`;
  return (
    <div className="pagina">
      <header className="encabezado"><h1>{personas.datos.total} personas</h1><p className="suave">{personas.datos.pro} con Pro, contándote a ti.</p></header>
      <Administracion key={`${buscar}:${pagina}`} buscar={buscar} personas={personas.datos.personas} invitaciones={invitaciones.ok ? invitaciones.datos : []} origen={entorno().appUrl} />
      <nav className="opciones" aria-label="Páginas">
        {pagina > 1 && <Link href={direccion(pagina - 1)}>Anteriores</Link>}
        {personas.datos.personas.length === POR_PAGINA && <Link href={direccion(pagina + 1)}>Siguientes</Link>}
      </nav>
    </div>
  );
}
