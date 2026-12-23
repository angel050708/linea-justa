import { FallaApi } from "@/components/aviso";
import { CabeceraCuotas } from "@/components/cabecera-cuotas";
import { TuCasa } from "@/components/tu-casa";
import { textoDeEjemplo } from "@/lib/cuotas";
import { intentar, obtenerCuenta, obtenerCuotas, obtenerFichas, obtenerJornada } from "@/lib/datos";
import { diaLargo } from "@/lib/formato";

export const metadata = { title: "Los precios de tu casa" };

export default async function PaginaTuCasa() {
  const jornada = await intentar(obtenerJornada());
  if (!jornada.ok) return <FallaApi falla={jornada.falla} que="la jornada" />;
  const { fecha, partidos } = jornada.datos;
  const [cuotas, equipos, cuenta] = await Promise.all([intentar(obtenerCuotas({ fecha, orden: "ev", limite: "40" })), obtenerFichas(), intentar(obtenerCuenta())]);
  return (
    <div className="pagina">
      <CabeceraCuotas titulo="Los precios de tu casa" cuotas={cuotas.ok ? cuotas.datos : null} />
      <TuCasa
        fecha={fecha} dia={diaLargo(fecha)} ejemplo={textoDeEjemplo(cuotas.ok ? cuotas.datos.lineas : [])}
        usos={cuenta.ok ? cuenta.datos.usoHoy : []} equipos={equipos} inicios={Object.fromEntries(partidos.map((partido) => [partido.id, partido.inicio]))}
      />
    </div>
  );
}
