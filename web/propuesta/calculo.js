/* Cuentas del prototipo. En la app salen de la API; aquí se calculan para que ningún número se contradiga. */
const NOMBRES = { pts: ["punto", "puntos"], reb: ["rebote", "rebotes"], ast: ["asistencia", "asistencias"], fg3: ["triple", "triples"] };
const ABIERTO = 0.5;

const enPalabras = (n, mercado) => `${n} ${NOMBRES[mercado][n === 1 ? 0 : 1]}`;
const cuota = (valor) => valor.toFixed(2);
const apellido = (id) => JUGADORES[id].nombre.split(" ").slice(1).join(" ");
const partidoDe = (jugador) => PARTIDOS.find((p) => [p.local, p.visita].includes(JUGADORES[jugador].equipo));
const enfrentamiento = (p) => `${p.visita} en ${p.local}`;
const marcador = (p) => p.periodos.reduce(([v, l], [a, b]) => [v + a, l + b], [0, 0]);
const nombrePeriodo = (n) => ["1.er", "2.º", "3.er", "4.º"][n - 1];
const relojDe = (p) => (p.estado === "final" ? "Final" : p.estado === "programado" ? p.hora : `${nombrePeriodo(p.periodo)} cuarto, ${p.reloj}`);

function minutosQueFaltan(p) {
  if (p.estado === "final") return 0;
  if (p.estado === "programado") return 48;
  const [min, seg] = p.reloj.split(":").map(Number);
  return (4 - p.periodo) * 12 + min + seg / 60;
}
const fraccionRestante = (p) => minutosQueFaltan(p) / 48;

/** Binomial negativa, la misma familia que usa el modelo. */
function reparto(media, dispersion = 14) {
  const base = media / (dispersion + media);
  const lista = [Math.pow(1 - base, dispersion)];
  for (let k = 0, suma = lista[0]; suma < 0.998 && k < 90; k++) { lista.push(lista[k] * ((k + dispersion) / (k + 1)) * base); suma += lista[k + 1]; }
  return lista;
}
function probabilidad(media, linea, lado) {
  const abajo = reparto(media).slice(0, Math.floor(linea) + 1).reduce((a, b) => a + b, 0);
  return lado === "mas" ? 1 - abajo : abajo;
}
/** Cien balones repartidos por resultado, sin perder ninguno al redondear. */
function cienBalones(media) {
  const lista = reparto(media), total = lista.reduce((a, b) => a + b, 0);
  const cuotas = lista.map((p, valor) => ({ valor, exacto: (p / total) * 100 }));
  cuotas.forEach((c) => (c.n = Math.floor(c.exacto)));
  let faltan = 100 - cuotas.reduce((a, c) => a + c.n, 0);
  [...cuotas].sort((a, b) => b.exacto - b.n - (a.exacto - a.n)).slice(0, faltan).forEach((c) => c.n++);
  return cuotas.filter((c) => c.n > 0);
}
const contar = (media, linea, lado) => cienBalones(media).reduce((n, c) => n + ((c.valor > linea) === (lado === "mas") ? c.n : 0), 0);

function analizar({ media, linea, lado, paga }) {
  const prob = probabilidad(media, linea, lado);
  const justa = 1 / prob, minima = Math.ceil(justa * 103) / 100;
  return { prob, justa, minima, de100: contar(media, linea, lado), ev: paga ? paga * prob - 1 : null };
}
const pagaDe = (pick) => Math.round(analizar(pick).justa * pick.sobre * 100) / 100;
const describir = ({ lado, linea, mercado }) => `${lado === "mas" ? "Más" : "Menos"} de ${linea} ${NOMBRES[mercado][1]}`;

function probLocal(p) {
  const [v, l] = marcador(p), queda = fraccionRestante(p);
  if (p.estado === "final") return l > v ? 1 : 0;
  const z = (l - v + p.ventajaLocal * queda) / (12.5 * Math.sqrt(queda) + 0.4);
  return 1 / (1 + Math.exp(-1.7 * z));
}

/** Cómo va una jugada seguida, dicho con palabras. */
function estadoJugada(j) {
  if (j.mercado === "ganador") {
    const p = PARTIDOS.find((uno) => uno.id === j.partido), [v, l] = marcador(p);
    const margen = p.local === j.equipo ? l - v : v - l;
    const prob = p.local === j.equipo ? probLocal(p) : 1 - probLocal(p);
    const termino = p.estado === "final";
    return { p, quien: EQUIPOS[j.equipo].nombre, que: "Gana el partido", margen, prob, resultado: termino ? (margen > 0 ? "gana" : "pierde") : "pendiente",
      texto: termino ? (margen > 0 ? "Ya salió" : "No salió") : margen > 0 ? `Va arriba por ${margen}` : margen < 0 ? `Va abajo por ${-margen}` : "Van empatados" };
  }
  const p = partidoDe(j.jugador), actual = JUGADORES[j.jugador].vivo?.[j.mercado] ?? 0, tope = Math.floor(j.linea);
  const paso = actual > j.linea, termino = p.estado === "final";
  const resultado = j.lado === "mas" ? (paso ? "gana" : termino ? "pierde" : "pendiente") : paso ? "pierde" : termino ? "gana" : "pendiente";
  const falta = tope + 1 - actual, margen = tope - actual;
  const texto = p.estado === "programado" ? `Empieza a las ${p.hora}`
    : resultado === "gana" ? "Ya salió"
    : resultado === "pierde" ? (j.lado === "menos" ? "Se pasó" : "No salió")
    : j.lado === "mas" ? `Le ${falta === 1 ? "falta" : "faltan"} ${falta}` : margen === 0 ? "Uno más y se pasa" : `Puede hacer ${margen} más`;
  const media = JUGADORES[j.jugador].media[j.mercado] * fraccionRestante(p) * 1.05 + 0.01;
  const prob = resultado === "gana" ? 1 : resultado === "pierde" ? 0 : probabilidad(media, j.linea - actual, j.lado);
  return { p, quien: JUGADORES[j.jugador].nombre, que: describir(j), actual, falta, resultado, texto, prob, vivo: p.estado !== "programado" };
}
function estadoBoleta(b) {
  const jugadas = b.jugadas.map((j) => ({ ...j, ...estadoJugada(j) }));
  const salieron = jugadas.filter((j) => j.resultado === "gana").length;
  const resultado = jugadas.some((j) => j.resultado === "pierde") ? "pierde" : salieron === jugadas.length ? "gana" : "pendiente";
  return { ...b, jugadas, salieron, resultado, prob: jugadas.reduce((p, j) => p * j.prob, 1) };
}
/** Una frase que responde "¿cómo voy?". */
function resumenBoleta(b) {
  if (b.resultado === "gana") return b.jugadas.length > 1 ? "Salieron todas." : "Salió.";
  if (b.resultado === "pierde") return b.jugadas.length > 1 ? "Una falló, así que el parlay ya no sale." : "Esta no salió.";
  const partes = b.jugadas.filter((j) => j.resultado === "pendiente").map((j) => j.mercado === "ganador" ? `que gane ${j.quien}`
    : j.lado === "mas" ? `${enPalabras(j.falta, j.mercado)} de ${apellido(j.jugador)}` : `que ${apellido(j.jugador)} no pase de ${Math.floor(j.linea)}`);
  return `${partes.length > 1 || b.jugadas.length > 1 ? "Falta" : "Falta"}${partes.length > 1 || /^\d/.test(partes[0]) && !partes[0].startsWith("1 ") ? "n" : ""} ${partes.join(" y ")}.`;
}
/** Con cuánto terminaría: lo que lleva más lo que suele hacer en lo que queda. */
const terminaria = (id, mercado) => Math.round(JUGADORES[id].vivo[mercado] + JUGADORES[id].media[mercado] * fraccionRestante(partidoDe(id)));

/** Últimos diez partidos, siempre iguales para el mismo jugador. */
function ultimosDiez(id, mercado) {
  let semilla = [...(id + mercado)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const azar = () => ((semilla = (semilla * 1664525 + 1013904223) >>> 0) / 4294967296);
  const media = JUGADORES[id].media[mercado];
  return Array.from({ length: 10 }, () => Math.max(0, Math.round(media + (azar() + azar() + azar() - 1.5) * media * 0.62)));
}
