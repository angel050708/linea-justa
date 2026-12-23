import { VEREDICTOS, type Veredicto as Tipo } from "@/lib/cuotas";

export function Veredicto({ tipo }: { tipo: Tipo }) {
  return <b className={tipo === "vale" ? "bien" : undefined}>{VEREDICTOS[tipo].nombre}</b>;
}
