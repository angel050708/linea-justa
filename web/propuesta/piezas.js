/* Piezas que devuelven HTML. data-n: número que rueda al cambiar. data-p: color que avanza hasta su nuevo lugar. */

/** El blanco siempre se lee encima: si el color principal es claro, el equipo usa el otro. */
const OSCUROS = { GSW: "#1d428a" };
const color = (abrev) => OSCUROS[abrev] ?? EQUIPOS[abrev].color;
const numero = (clave, valor, clase = "") => `<span class="cartel ${clase}"><span class="rueda" data-n="${clave}">${valor}</span></span>`;
const de100 = (prob) => Math.round(prob * 100);
const posicionPartido = (p) => 100 - de100(probLocal(p));

const corto = (abrev) => EQUIPOS[abrev].nombre.length > 9 ? abrev : EQUIPOS[abrev].nombre;

function franja(p, { abierto = false } = {}) {
  const vivo = p.estado === "en_vivo", [v, l] = marcador(p), pos = posicionPartido(p);
  const favorito = pos >= 50 ? "visita" : "local";
  const lado = (abrev, puntos, gana) => vivo
    ? `<div><p class="equipo">${EQUIPOS[abrev].nombre}</p>${`<p>${numero(`${p.id}-${abrev}`, puntos, "tanteo")}</p>`}</div>`
    : `<div class="${p.estado === "final" && !gana ? "pierde" : ""}"><p class="cartel nombre-grande">${EQUIPOS[abrev].nombre}${p.estado === "final" ? ` ${puntos}` : ""}</p></div>`;
  const centro = vivo ? `<span class="ficha-reloj">${nombrePeriodo(p.periodo)} ${p.reloj}</span>` : p.estado === "final" ? "Final" : `<span class="ficha-reloj">${p.hora.replace(" p. m.", "")}</span>`;
  const etiqueta = abierto ? "div" : `a href="#/partido/${p.id}"`;
  return `<${etiqueta} class="franja color ${abierto ? "abierto" : ""}" data-estado="${p.estado}" style="--visita:${color(p.visita)};--local:${color(p.local)};--gana:${color(l > v ? p.local : p.visita)}">
        <div class="cruce">${lado(p.visita, v, v > l)}<div class="centro">${centro}${abierto && vivo ? `${cuartos(p)}<p>${ultimaJugada(p).texto}</p>` : ""}</div>${lado(p.local, l, l > v)}</div>
    ${p.estado === "final" ? "" : `<div class="tira-prob" data-p="franja-${p.id}" style="--p:${pos}"><span class="visita"></span><span class="raya" data-lado="${favorito}"><b>${corto(p[favorito])} gana ${Math.max(pos, 100 - pos)} de 100</b></span></div>`}
  </${abierto ? "div" : "a"}>`;
}

const cuartos = (p) => {
  const total = marcador(p);
  return `<table class="cuartos"><thead><tr><th><span class="solo-lector">Equipo</span></th>${p.periodos.map((_, i) => `<th scope="col">${nombrePeriodo(i + 1)}</th>`).join("")}<th scope="col">Total</th></tr></thead><tbody>
    ${[p.visita, p.local].map((abrev, k) => `<tr><th scope="row">${EQUIPOS[abrev].nombre}</th>${p.periodos.map((c) => `<td>${c[k]}</td>`).join("")}<td>${total[k]}</td></tr>`).join("")}</tbody></table>`;
};
const ultimaJugada = (p) => estado.relato[p.id][0];
const pasaAhora = (p) => {
  const tuya = seguidas().find((j) => j.p.id === p.id && j.resultado === "pendiente" && j.jugador);
  return `<p class="pasa"><span>${ultimaJugada(p).texto}</span>${tuya ? `<b>${apellido(tuya.jugador)}: ${tuya.texto.toLowerCase()}</b>` : ""}</p>`;
};

/** El color avanza; la línea es hasta dónde tiene que llegar. */
const medida = ({ clave = "", lleno, linea, tono, alta = false, menos = false, espera = false }) =>
  `<div class="medida" ${alta ? "data-alta" : ""} ${menos ? "data-menos" : ""} ${espera ? "data-espera" : ""} aria-hidden="true" style="--c:${tono ?? "var(--tinta)"};--l:${linea}"><div class="riel"><i ${clave ? `data-p="${clave}"` : ""} style="--p:${lleno}"></i></div><span class="linea"></span></div>`;

const dorsal = (id) => `<span class="dorsal" style="--c:${color(JUGADORES[id].equipo)}" aria-hidden="true">${JUGADORES[id].dorsal}</span>`;

function mia(j, clave) {
  const equipo = j.jugador ? JUGADORES[j.jugador].equipo : j.equipo;
  const destino = j.jugador ? `#/jugador/${j.jugador}` : `#/partido/${j.partido}`;
  const tope = j.linea * 1.25;
  const barra = j.jugador ? medida({ clave, lleno: Math.min(100, (j.actual / tope) * 100), linea: 80, tono: color(equipo), alta: true, menos: j.lado === "menos" })
    : medida({ clave, lleno: de100(j.prob), linea: 50, tono: color(equipo), alta: true });
  const tono = j.resultado === "gana" ? "bien" : j.resultado === "pierde" ? "mal" : "";
  return `<a class="mia" href="${destino}"><div><h3>${j.quien}</h3><p class="suave">${j.que}</p></div>
    ${j.jugador ? numero(clave, j.actual, "lleva") : `<span class="cartel lleva">${j.margen > 0 ? "+" : ""}${j.margen}</span>`}${barra}
    <p class="estado"><b class="${tono}">${j.texto}</b><span class="suave">${relojDe(j.p)}</span></p></a>`;
}

const MAS = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2 8h12"/></svg>`;
const SI = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m2 8.500 4 4L14 4"/></svg>`;
const NO = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13"/></svg>`;
const enLempiras = (paga) => `Con L&nbsp;100 cobras L&nbsp;${Math.round(paga * 100)}`;
const descripcion = (pick) => describir(pick);
const enBoleta = (id) => estado.armando.includes(id);
const botonPrecio = (pick) => `<button type="button" class="precio" data-accion="precio" data-id="${pick.id}" aria-pressed="${enBoleta(pick.id)}" aria-label="${descripcion(pick)} de ${JUGADORES[pick.jugador].nombre}, paga ${cuota(pagaDe(pick))}">${enBoleta(pick.id) ? SI : MAS}${cuota(pagaDe(pick))}</button>`;

/** El color es cuántas veces sale; la línea, cuántas tendría que salir para no perder con ese precio. */
function jugada(pick) {
  const { de100: sale, justa } = analizar(pick), paga = pagaDe(pick), falta = Math.ceil(100 / paga);
  const conviene = paga > justa;
  return `<li class="jugada">${dorsal(pick.jugador)}
    <div><h3><a href="#/jugador/${pick.jugador}" style="text-decoration:none">${JUGADORES[pick.jugador].nombre}</a></h3><p class="que">${descripcion(pick)}</p></div>
    ${botonPrecio(pick)}
    <div class="abajo">${medida({ lleno: sale, linea: 100 / paga, tono: color(JUGADORES[pick.jugador].equipo) })}
      <p><span>Sale ${sale} de 100${conviene ? "" : `, necesita ${falta}`}</span><span class="${conviene ? "bien" : "suave"}">${conviene ? `${pick.casa} paga de más` : `${pick.casa}, justo ${cuota(justa)}`}</span></p></div></li>`;
}

function estelar(pick) {
  const { mercado, lado, media } = pick, linea = estado.linea ?? pick.linea;
  const lista = reparto(media), hasta = Math.min(lista.length, Math.ceil(media * 2.1)), alto = Math.max(...lista);
  const { de100: sale, justa } = analizar({ ...pick, linea }), propia = linea === pick.linea, paga = pagaDe(pick);
  const p = partidoDe(pick.jugador);
  return `<section class="estelar color" style="--c:${color(JUGADORES[pick.jugador].equipo)}" aria-label="La mejor de hoy">
    <div class="texto-estelar"><p class="quien">${JUGADORES[pick.jugador].nombre}, ${enfrentamiento(p)}, ${p.hora}</p>
      <h2>${lado === "mas" ? "Más" : "Menos"} de ${linea} ${NOMBRES[mercado][1]}</h2>
      <div class="trato">${propia ? botonPrecio(pick) : ""}<p>${propia ? `${pick.casa} paga <b>${cuota(paga)}</b>.<br>Lo justo es <b>${cuota(justa)}</b>.<br>${enLempiras(paga)}. Visto a las 4:30 p. m.` : `Con esa línea, lo justo es <b>${cuota(justa)}</b>.<br><button type="button" data-accion="linea-original" class="enlace" style="text-decoration:underline">Volver a ${pick.linea}</button>`}</p></div></div>
    <div class="grafico"><div class="columnas" data-hasta="${hasta}">${lista.slice(0, hasta).map((prob, k) => `<i class="${(k > linea) === (lado === "mas") ? "si" : ""}" style="--h:${(prob / alto) * 100}"></i>`).join("")}
        <span class="palo" role="slider" tabindex="0" aria-label="Mover la línea" aria-valuemin="0.5" aria-valuemax="${hasta - 1.5}" aria-valuenow="${linea}" style="--x:${((linea + 0.5) / hasta) * 100}"><b>${linea}</b></span></div>
      <div class="reglilla" aria-hidden="true">${lista.slice(0, hasta).map((_, k) => `<span>${k % (hasta > 24 ? 5 : 2) ? "" : k}</span>`).join("")}</div>
      <p style="margin-top:0.75rem;font-size:1.125rem"><b>Sale ${sale} de 100.</b> Arrastra la línea para probar otra.</p></div></section>`;
}

const masEnPro = (n, que) => `<div class="pro"><p class="cartel">${n} más ${que} en Pro</p><a class="boton" data-suave href="#/cuenta">Ver Pro</a></div>`;
