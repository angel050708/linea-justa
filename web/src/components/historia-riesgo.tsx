import type { TramoRiesgo } from "@/lib/contrato";
import { historiaDeTramo } from "@/lib/vivo";

export function HistoriaRiesgo({ tramos }: { tramos: TramoRiesgo[] }) {
  return (
    <>
      <p className="suave">Pagan 3 o más: salen pocas veces y a la larga se pierde. Si las juegas, que sea por diversión.</p>
      {tramos.map((tramo) => <p key={tramo.desde}>{historiaDeTramo(tramo)}</p>)}
    </>
  );
}
