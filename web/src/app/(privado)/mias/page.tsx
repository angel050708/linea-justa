import { ArmadorParlay } from "@/components/armador-parlay";
import { FallaApi } from "@/components/aviso";
import { MisBoletas } from "@/components/mis-boletas";
import { intentar, obtenerFichas, obtenerSeguidas } from "@/lib/datos";
import marco from "../marco.module.css";
import estilos from "../parlays/parlays.module.css";

export const metadata = { title: "Mis jugadas" };

export default async function Mias() {
  const [seguidas, tonos] = await Promise.all([intentar(obtenerSeguidas()), obtenerFichas()]);
  return (
    <div className={`${marco.marco} ${estilos.parlays}`}>
      <div className={marco.lado}><ArmadorParlay /></div>
      <div className={marco.bloque}>
        <h1>Mis jugadas</h1>
        {seguidas.ok ? <MisBoletas key={seguidas.datos.boletas.map(({ id }) => id).join()} inicial={seguidas.datos} tonos={tonos} /> : <FallaApi falla={seguidas.falla} que="tus jugadas" />}
      </div>
    </div>
  );
}
