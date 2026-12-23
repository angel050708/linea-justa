import { Medida } from "@/components/medida";
import estilos from "./cargando.module.css";

export default function Cargando() {
  return (
    <div className={estilos.cargando} role="status">
      <Medida alta lleno={45} linea={60} />
      <p className="suave">Cargando proyecciones…</p>
    </div>
  );
}
