import type { Cuotas } from "@/lib/contrato";
import { fechaHora, plural } from "@/lib/formato";
import estilos from "./cabecera-cuotas.module.css";

export function CabeceraCuotas({ titulo, cuotas }: { titulo: string; cuotas: Cuotas | null }) {
  return (
    <header className="encabezado">
      <h1>{titulo}</h1>
      <p className="suave" style={{ maxWidth: "64ch" }}>
        El precio justo sale de lo que paga el mercado, con un ajuste pequeño del modelo. Conviene apostar solo cuando una casa paga más que eso.
      </p>
      {cuotas && <Frescura cuotas={cuotas} />}
    </header>
  );
}

function Frescura({ cuotas: { actualizada, casas } }: { cuotas: Cuotas }) {
  const conPrecios = casas.filter((casa) => casa.lineas > 0);
  const bolsas = conPrecios.filter((casa) => casa.tipo === "bolsa").map((casa) => casa.nombre);
  return (
    <details className={estilos.frescura}>
      <summary>
        <span>{actualizada ? `Precios vistos ${fechaHora(actualizada)}` : "Aún no se ha visto ningún precio para este día"}</span>
        {conPrecios.length > 0 && <span>{plural(conPrecios.length, "casa cubierta", "casas cubiertas")}</span>}
      </summary>
      <ul>{conPrecios.map((casa) => <li key={casa.id}><b>{casa.nombre}</b> <span>{casa.tipo === "bolsa" ? "bolsa, " : ""}{plural(casa.lineas, "jugada", "jugadas")}</span></li>)}</ul>
      <p>Se revisan cada 30 minutos entre las 10 de la mañana y las 10 de la noche, hora de Honduras. El precio puede cambiar antes de que apuestes: confírmalo siempre.</p>
      {bolsas.length > 0 && <p>{bolsas.join(" y ")} {bolsas.length > 1 ? "son bolsas" : "es una bolsa"}: la gente se compra y se vende las apuestas entre sí. No en todos los países dejan usarlas, así que revisa si están permitidas en el tuyo. Sus precios aquí ya descuentan la comisión.</p>}
    </details>
  );
}
