"use strict";
/* Una sola fuente de duraciones y curvas para lo que mueve JavaScript. Las mismas viven en base.css como variables. */

const CURVA = { sale: "cubic-bezier(0.23, 1, 0.32, 1)", viaja: "cubic-bezier(0.77, 0, 0.175, 1)", hoja: "cubic-bezier(0.32, 0.72, 0, 1)" };
const TIEMPO = { toque: 120, corto: 180, medio: 260, viaje: 420, eco: 1400 };
const preferencia = matchMedia("(prefers-reduced-motion: reduce)");
const ritmo = { factor: 1 };

/** Con movimiento reducido no hay desplazamientos: el estado nuevo queda puesto de inmediato y el texto lo cuenta. */
function animar(elemento, cuadros, { duracion = TIEMPO.medio, curva = CURVA.sale, espera = 0, siempre = false } = {}) {
  if (!elemento || document.hidden || (preferencia.matches && !siempre)) return null;
  return elemento.animate(cuadros, { duration: duracion * ritmo.factor, delay: espera * ritmo.factor, easing: curva, fill: "backwards" });
}

/** Marcador: el dígito viejo sube y sale, el nuevo entra por debajo. Solo se mueve el que cambió. */
function escribirNumero(nodo, valor) {
  const texto = String(valor);
  if (nodo.dataset.v === texto) return false;
  const antes = nodo.dataset.v ?? "";
  nodo.dataset.v = texto;
  const conSolapa = [...texto].map((digito, i) => {
    const celda = document.createElement("span");
    celda.className = "digito";
    const nuevo = document.createElement("span");
    nuevo.textContent = digito;
    celda.append(nuevo);
    const viejo = antes.length === texto.length ? antes[i] : null;
    if (antes && viejo !== digito) {
      animar(nuevo, [{ transform: "translateY(70%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duracion: TIEMPO.viaje });
      if (viejo && !preferencia.matches && !document.hidden) {
        const sombra = document.createElement("span");
        sombra.textContent = viejo;
        celda.append(sombra);
        const salida = animar(sombra, [{ transform: "none", opacity: 1 }, { transform: "translateY(-70%)", opacity: 0 }], { duracion: TIEMPO.medio });
        if (salida) salida.onfinish = () => sombra.remove(); else sombra.remove();
      }
    }
    return celda;
  });
  nodo.replaceChildren(...conSolapa);
  return Boolean(antes);
}

/** Transición entre lista y detalle: las piezas con el mismo nombre viajan de un lugar al otro. */
function nombrarPiezas(raiz, id) {
  const contenedor = raiz.closest?.(`[data-viaje="${id}"]`) ?? document.querySelector(`main [data-viaje="${id}"]`);
  const piezas = [...(contenedor?.querySelectorAll("[data-pieza]") ?? [])].filter((pieza) => pieza.checkVisibility());
  for (const pieza of piezas) pieza.style.viewTransitionName = `pieza-${pieza.dataset.pieza}`;
  return () => { for (const pieza of piezas) pieza.style.viewTransitionName = ""; };
}

function cambiarVista(pintar, viaje) {
  if (!document.startViewTransition || preferencia.matches || document.hidden) return pintar();
  let soltar = viaje ? nombrarPiezas(viaje.origen ?? document.body, viaje.id) : () => {};
  const transicion = document.startViewTransition(() => {
    soltar();
    pintar();
    if (viaje) soltar = nombrarPiezas(document.body, viaje.id);
  });
  transicion.finished.finally(() => soltar());
}

/** El balón viaja desde el botón hasta "Mis jugadas": enseña dónde quedó guardado lo que se tocó. */
function lanzarBalon(origen, destino) {
  if (preferencia.matches || !origen || !destino) return;
  const a = origen.getBoundingClientRect(), b = destino.getBoundingClientRect();
  const balon = Object.assign(document.createElement("span"), { className: "balon-viajero", ariaHidden: "true" });
  document.body.append(balon);
  const [x0, y0, x1, y1] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2];
  const cima = Math.min(y0, y1) - 60;
  const vuelo = animar(balon, [
    { transform: `translate(${x0}px, ${y0}px)`, opacity: 1, easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
    { transform: `translate(${(x0 + x1) / 2}px, ${cima}px)`, opacity: 1, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)" },
    { transform: `translate(${x1}px, ${y1}px) scale(0.7)`, opacity: 1 },
  ], { duracion: 520, curva: "linear" });
  if (!vuelo) return balon.remove();
  vuelo.onfinish = () => { balon.remove(); botar(destino); };
}

const botar = (elemento, altura = 4) => animar(elemento, [
  { transform: "none", easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" }, { transform: `translateY(-${altura}px)`, offset: 0.4, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)" }, { transform: "none" },
], { duracion: 300, curva: "linear" });

/** Arrastrar con el dedo: sigue 1 a 1, frena en el borde y decide por distancia o por velocidad. */
function arrastrable(elemento, { eje, puede = () => true, mover, soltar }) {
  let inicio = null;
  elemento.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || inicio || !puede(e)) return;
    inicio = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, activo: false };
  });
  elemento.addEventListener("pointermove", (e) => {
    if (!inicio || e.pointerId !== inicio.id) return;
    const [propio, otro] = eje === "x" ? [e.clientX - inicio.x, e.clientY - inicio.y] : [e.clientY - inicio.y, e.clientX - inicio.x];
    if (!inicio.activo) {
      if (Math.abs(otro) > 10 && Math.abs(otro) > Math.abs(propio)) { inicio = null; return; }
      if (Math.abs(propio) < 8) return;
      inicio.activo = true;
      elemento.setPointerCapture(e.pointerId);
    }
    mover(propio);
  });
  const fin = (e) => {
    if (!inicio || e.pointerId !== inicio.id) return;
    const { activo, x, y, t } = inicio;
    inicio = null;
    if (!activo) return;
    const distancia = e.type === "pointercancel" ? 0 : eje === "x" ? e.clientX - x : e.clientY - y;
    soltar(distancia, Math.abs(distancia) / Math.max(1, e.timeStamp - t));
  };
  elemento.addEventListener("pointerup", fin);
  elemento.addEventListener("pointercancel", fin);
}
