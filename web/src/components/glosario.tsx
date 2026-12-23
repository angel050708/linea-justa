import estilos from "./glosario.module.css";

const TERMINOS = {
  justa: ["Cuota justa", "El precio al que, repitiendo la jugada muchas veces, no ganas ni pierdes."],
  minima: ["Cuota mínima", "El precio desde el que la jugada te conviene. Si pagan menos, déjala pasar."],
  ev: ["Valor esperado (EV)", "Lo que ganarías en promedio por cada 100 apostados si repitieras la misma jugada muchas veces."],
} as const;

export function Glosario({ terminos }: { terminos: (keyof typeof TERMINOS)[] }) {
  return (
    <dl className={estilos.glosario}>
      {terminos.map((clave) => (
        <div key={clave}>
          <dt>{TERMINOS[clave][0]}</dt>
          <dd>{TERMINOS[clave][1]}</dd>
        </div>
      ))}
    </dl>
  );
}
