const PRIMERAS = { 1: ["2:31", "DEN", "Baquedano pide el balón arriba"], 2: ["3:42", "CLE", "Tiempo muerto de Cavaliers"] };
const estado = {
  paso: 0, boletas: BOLETAS, armando: [], abierta: false, linea: null,
  relato: Object.fromEntries(Object.entries(JUGADAS_PREVIAS).map(([id, lista]) => [id, lista.map(([reloj, equipo, texto, v, l, puntos]) => ({ reloj, equipo, texto, v, l, puntos }))])),
};
const $ = (selector) => document.querySelector(selector);
const anteriores = { n: new Map(), p: new Map() };

/** Vuelve a pintar y deja que solo se mueva lo que cambió: el dígito rueda y el color corre hasta su nuevo lugar. */
function pintar() {
  const [, seccion = "hoy", dato] = location.hash.split("/");
  const enfocado = document.activeElement?.dataset?.id;
  $("#pantalla").innerHTML = (PANTALLAS[seccion] ?? PANTALLAS.hoy)(dato);
  const activa = { partido: "hoy", jugador: "explorar" }[seccion] ?? seccion;
  $("#menu").innerHTML = SECCIONES.map(([ruta, texto]) => `<a href="#/${ruta}" ${ruta === activa ? 'aria-current="page"' : ""}>${texto}</a>`).join("");
  pintarBoleta();
  const pestana = $(".pestanas [aria-current]");
  if (pestana) pestana.parentElement.scrollLeft = pestana.offsetLeft - 16;
  if (enfocado) $(`[data-id="${enfocado}"]`)?.focus({ preventScroll: true });
  for (const nodo of document.querySelectorAll("[data-n]")) {
    const nuevo = nodo.textContent, viejo = anteriores.n.get(nodo.dataset.n);
    anteriores.n.set(nodo.dataset.n, nuevo);
    if (viejo && viejo !== nuevo) { nodo.dataset.v = viejo; escribirNumero(nodo, nuevo); }
  }
  for (const nodo of document.querySelectorAll("[data-p]")) {
    const nuevo = nodo.style.getPropertyValue("--p"), viejo = anteriores.p.get(nodo.dataset.p);
    anteriores.p.set(nodo.dataset.p, nuevo);
    if (viejo === undefined || viejo === nuevo) continue;
    nodo.style.setProperty("--p", viejo);
    nodo.getBoundingClientRect();
    nodo.style.setProperty("--p", nuevo);
  }
}

function pintarBoleta() {
  const picks = estado.armando.map((id) => PICKS.find((p) => p.id === id)), caja = $("#armando");
  caja.hidden = !picks.length;
  if (!picks.length) return;
  const paga = picks.reduce((x, p) => x * pagaDe(p), 1), prob = picks.reduce((x, p) => x * analizar(p).prob, 1);
  caja.innerHTML = `<button type="button" class="resumen" data-accion="abrir-boleta" aria-expanded="${estado.abierta}"><span><b>${picks.length === 1 ? "1 jugada" : `Parlay de ${picks.length}`}</b><br><span class="suave">Sale ${de100(prob)} de 100. ${enLempiras(paga)}</span></span>${numero("boleta", cuota(paga))}</button>
    ${estado.abierta ? `<div class="dentro"><ul>${picks.map((p) => `<li><span><b>${JUGADORES[p.jugador].nombre}</b><br>${describir(p)}</span><span class="cartel">${cuota(pagaDe(p))}</span><button type="button" class="quitar" data-accion="precio" data-id="${p.id}">Quitar</button></li>`).join("")}</ul><button type="button" class="boton" data-accion="seguir">Seguirla en vivo</button></div>` : ""}`;
}

function siguiente() {
  const evento = GUION[estado.paso++];
  if (!evento) return;
  const [id, periodo, reloj, equipo, texto, efectos, fin] = evento, p = PARTIDOS.find((uno) => uno.id === id);
  if (periodo > p.periodos.length) p.periodos.push([0, 0]);
  Object.assign(p, { periodo, reloj, ...(fin && { estado: "final" }) });
  let puntos = 0;
  for (const [quien, cambios] of efectos) {
    for (const [clave, n] of Object.entries(cambios)) JUGADORES[quien].vivo[clave] += n;
    puntos += cambios.pts ?? 0;
  }
  if (puntos) p.periodos.at(-1)[equipo === p.local ? 1 : 0] += puntos;
  const [v, l] = marcador(p);
  estado.relato[id].unshift({ reloj, equipo, texto, v, l, puntos });
  pintar();
  if (puntos) $("#avisos").textContent = `${texto}. ${p.visita} ${v}, ${p.local} ${l}`;
}

const ACCIONES = {
  siguiente,
  tema() { const raiz = document.documentElement; raiz.dataset.tema = raiz.dataset.tema === "oscuro" ? "claro" : "oscuro"; },
  precio({ id }) {
    estado.armando = estado.armando.includes(id) ? estado.armando.filter((x) => x !== id) : [...estado.armando, id];
    if (!estado.armando.length) estado.abierta = false;
    pintar();
  },
  "abrir-boleta"() { estado.abierta = !estado.abierta; pintarBoleta(); },
  seguir() {
    const picks = estado.armando.map((id) => PICKS.find((p) => p.id === id));
    estado.boletas = [{ id: `n${Date.now()}`, nombre: "Parlay nuevo", cuota: picks.reduce((x, p) => x * pagaDe(p), 1), jugadas: picks.map(({ jugador, mercado, lado, linea }) => ({ jugador, mercado, lado, linea })) }, ...estado.boletas];
    Object.assign(estado, { armando: [], abierta: false });
    location.hash = "#/mias";
  },
  "linea-original"() { estado.linea = null; pintar(); },
};
document.addEventListener("click", (e) => {
  const boton = e.target.closest("[data-accion]");
  if (boton) ACCIONES[boton.dataset.accion]?.(boton.dataset);
});

function moverLinea(valor, tope) {
  const nueva = Math.max(0.5, Math.min(tope - 1.5, Math.floor(valor) + 0.5));
  if (nueva === (estado.linea ?? deTipo("bien")[0].linea)) return;
  estado.linea = nueva === deTipo("bien")[0].linea ? null : nueva;
  $(".estelar").outerHTML = estelar(deTipo("bien")[0]);
}
let arrastra = null;
document.addEventListener("pointerdown", (e) => {
  const zona = e.target.closest(".columnas");
  if (zona) { const caja = zona.getBoundingClientRect(); arrastra = { x: caja.left, ancho: caja.width, hasta: Number(zona.dataset.hasta) }; }
});
document.addEventListener("pointermove", (e) => { if (arrastra) moverLinea(((e.clientX - arrastra.x) / arrastra.ancho) * arrastra.hasta - 0.5, arrastra.hasta); });
for (const fin of ["pointerup", "pointercancel"]) document.addEventListener(fin, () => (arrastra = null));
document.addEventListener("keydown", (e) => {
  const palo = e.target.closest?.(".palo"), paso = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (!palo || !paso) return;
  e.preventDefault();
  moverLinea(Number(palo.getAttribute("aria-valuenow")) + paso, Number(palo.parentElement.dataset.hasta));
  $(".palo").focus();
});

addEventListener("hashchange", () => { cambiarVista(() => { pintar(); scrollTo(0, 0); }); });
if (parametros.has("extremo")) {
  Object.assign(EQUIPOS.OKC, { nombre: "Timberwolves" });
  Object.assign(EQUIPOS.DEN, { nombre: "Trail Blazers" });
  Object.assign(EQUIPOS.MIA, { nombre: "Timberwolves" });
  Object.assign(EQUIPOS.GSW, { nombre: "Trail Blazers" });
  PARTIDOS[0].periodos = [[40, 48], [38, 45], [39, 46]];
  JUGADORES.zuniga.nombre = "Shai Gilgeous-Alexander";
}
for (let i = 0; i < Number(parametros.get("paso") ?? 0); i++) siguiente();
estado.armando = (parametros.get("boleta") ?? "").split(",").filter(Boolean);
estado.abierta = parametros.has("abierta");
pintar();
if (!parametros.has("quieto")) setInterval(() => { if (!document.hidden && !arrastra) siguiente(); }, 5000);
