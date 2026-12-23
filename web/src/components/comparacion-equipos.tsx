import type { Equipo, PerfilEquipo } from "@/lib/contrato";
import { decimal } from "@/lib/formato";
import { Siglas } from "./siglas";

export interface LadoPartido {
  equipo: Equipo;
  perfil: PerfilEquipo;
  rival: Equipo;
}

const puesto = (numero: number) => `${numero}.º de 30`;
const FILAS: { nombre: string; ayuda?: string; valor: (perfil: PerfilEquipo) => string; puesto?: (perfil: PerfilEquipo) => string }[] = [
  { nombre: "Ataque", ayuda: "puntos por 100 posesiones", valor: (p) => decimal(p.ofensiva), puesto: (p) => puesto(p.puestoOfensiva) },
  { nombre: "Defensa", ayuda: "puntos que recibe por 100 posesiones", valor: (p) => decimal(p.defensiva), puesto: (p) => puesto(p.puestoDefensiva) },
  { nombre: "Ritmo", ayuda: "posesiones por partido", valor: (p) => decimal(p.ritmo) },
  { nombre: "Descanso", ayuda: "días sin jugar", valor: (p) => (p.diasDescanso === null ? "sin dato" : String(p.diasDescanso)) },
  { nombre: "Últimos 10", valor: (p) => `${p.ultimos.filter((uno) => uno === "G").length}-${p.ultimos.filter((uno) => uno === "P").length}` },
];

export function ComparacionEquipos({ lados }: { lados: LadoPartido[] }) {
  return (
    <div className="tabla-envoltura">
      <table className="tabla">
        <thead><tr><td />{lados.map(({ equipo }) => <th key={equipo.id} scope="col"><Siglas equipo={equipo} /></th>)}</tr></thead>
        <tbody>
          {FILAS.map((fila) => (
            <tr key={fila.nombre}>
              <th scope="row">{fila.nombre}{fila.ayuda && <small className="suave" style={{ display: "block", fontWeight: 400, fontSize: "0.875rem" }}>{fila.ayuda}</small>}</th>
              {lados.map(({ equipo, perfil }) => (
                <td key={equipo.id}><span className="num" style={{ fontSize: "1.125rem" }}>{fila.valor(perfil)}</span>{fila.puesto && <small className="suave" style={{ display: "block", fontSize: "0.875rem" }}>{fila.puesto(perfil)}</small>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
