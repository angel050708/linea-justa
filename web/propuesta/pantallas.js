const SECCIONES = [["hoy", "Hoy"], ["jugadas", "Jugadas"], ["mias", "Mías"], ["explorar", "Explorar"], ["cuenta", "Cuenta"]];
const PESTANAS = [["", "Pagan de más"], ["comparar", "Si tu casa paga"], ["arriesgadas", "Arriesgadas"], ["tu-casa", "Tu casa"], ["aciertos", "Aciertos"]];

const seguidas = () => estado.boletas.flatMap((b) => estadoBoleta(b).jugadas.map((j, i) => ({ ...j, clave: `${b.id}-${i}` })));
const deTipo = (tipo) => PICKS.filter((p) => p.tipo === tipo);
const pestanas = (actual) => `<nav class="pestanas" aria-label="Tipos de jugada">${PESTANAS.map(([ruta, texto]) => `<a href="#/jugadas${ruta && `/${ruta}`}" ${ruta === actual ? 'aria-current="page"' : ""}>${texto}</a>`).join("")}</nav>`;

function tuyas({ titulo = "Las tuyas", partido, maximo = 4 } = {}) {
  const lista = seguidas().filter((j) => !partido || j.p.id === partido);
  return `<section class="bloque"><div class="titulo"><h2>${titulo}</h2>${partido ? "" : `<a class="enlace" href="#/mias">Ver todas</a>`}</div>
    ${lista.length ? `<div>${lista.slice(0, maximo).map((j) => mia(j, `t-${j.clave}`)).join("")}</div>` : `<p class="suave">Toca un precio en Jugadas y aquí la ves avanzar.</p>`}</section>`;
}

const PANTALLAS = {
  hoy() {
    const de = (cual) => PARTIDOS.filter((p) => p.estado === cual), vivos = de("en_vivo"), luego = de("programado"), listos = de("final");
    return `<div class="dos"><div>
      <h1 class="solo-lector">Martes 22 de diciembre</h1>
      <nav class="dias" aria-label="Día"><span class="cartel" style="font-size:clamp(2.75rem,12vw,4.5rem)">Martes 22</span><a href="#/hoy">Mié 23</a><a href="#/hoy">Jue 24</a></nav>
      <ul class="muro">${vivos.map((p) => `<li>${franja(p)}${pasaAhora(p)}</li>`).join("")}</ul>
      <div class="solo-telefono" style="padding-bottom:1.5rem">${tuyas({ maximo: 3 })}</div>
      <ul class="muro">${luego.map((p) => `<li>${franja(p)}</li>`).join("")}</ul>
      <div style="height:3px"></div>
      ${estelar(deTipo("bien")[0])}
      <div style="height:3px"></div>
      <ul class="muro" style="grid-template-columns:1fr">${listos.map((p) => `<li>${franja(p)}</li>`).join("")}</ul>
    </div><div class="lado"><div class="pegado"><div class="solo-ancho">${tuyas()}</div>
      <section class="bloque"><div class="titulo"><h2>También pagan de más</h2><a class="enlace" href="#/jugadas">Ver todas</a></div><ul class="lista angosta">${deTipo("bien").slice(1, 4).map(jugada).join("")}</ul></section></div></div></div>`;
  },

  partido(id) {
    const p = PARTIDOS.find((uno) => uno.id === Number(id)) ?? PARTIDOS[0];
    const equipo = (abrev) => Object.values(JUGADORES).filter((j) => j.equipo === abrev && j.vivo);
    const caja = (abrev) => `<div><h2 style="margin-bottom:.5rem">${EQUIPOS[abrev].nombre}</h2><table class="caja"><thead><tr><th scope="col">En cancha</th><th scope="col">Pts</th><th scope="col">Reb</th><th scope="col">Ast</th><th scope="col">Tiros</th><th scope="col">Faltas</th></tr></thead><tbody>
      ${equipo(abrev).sort((a, b) => b.vivo.enCancha - a.vivo.enCancha || b.vivo.pts - a.vivo.pts).map((j) => `<tr ${j.vivo.enCancha ? "" : "data-banca"}><th scope="row"><a href="#/jugador/${j.id}">${apellido(j.id)}</a>${j.vivo.enCancha ? "" : " (banca)"}</th><td>${numero(`c-${j.id}-pts`, j.vivo.pts)}</td><td>${j.vivo.reb}</td><td>${j.vivo.ast}</td><td>${j.vivo.metidos}/${j.vivo.tirados}</td><td class="${j.vivo.faltas > 3 ? "mal" : ""}">${j.vivo.faltas}</td></tr>`).join("")}</tbody></table></div>`;
    const mejores = [...equipo(p.visita), ...equipo(p.local)].sort((a, b) => b.vivo.pts - a.vivo.pts).slice(0, 5), tope = Math.max(...mejores.map((j) => terminaria(j.id, "pts"))) * 1.02;
    if (p.estado !== "en_vivo") return `<a class="volver" href="#/hoy">Volver a hoy</a>${franja(p, { abierto: true })}<section class="bloque"><p>${p.estado === "final" ? "Terminó." : `Empieza a las ${p.hora}. ${p.bajas}.`}</p></section>`;
    return `<h1 class="solo-lector">${EQUIPOS[p.visita].nombre} en ${EQUIPOS[p.local].nombre}</h1>
      ${franja(p, { abierto: true })}
      <div class="dos"><div>
        <section class="bloque"><h2>Con cuántos terminan</h2><p class="suave">El color es lo que llevan. La raya punteada, donde acabarían.</p>
          <ul class="lista">${mejores.map((j) => `<li><a class="mia" style="border:0" href="#/jugador/${j.id}"><div><h3>${j.nombre}</h3></div><span class="chico"><b>${j.vivo.pts}</b> de unos <b>${terminaria(j.id, "pts")}</b></span>${medida({ clave: `m-${j.id}`, lleno: (j.vivo.pts / tope) * 100, linea: (terminaria(j.id, "pts") / tope) * 100, tono: color(j.equipo), espera: true })}</a></li>`).join("")}</ul></section>
        <section class="bloque parejas" style="padding-top:2.5rem">${caja(p.visita)}${caja(p.local)}</section>
      </div><div class="lado"><div class="pegado">
        ${tuyas({ titulo: "Las tuyas aquí", partido: p.id })}
        <section class="bloque solo-telefono"><h2>Por cuarto</h2>${cuartos(p)}</section>
        <section class="bloque"><h2>Lo que va pasando</h2><ol class="relato">${estado.relato[p.id].slice(0, 9).map((r) => `<li style="--c:${r.equipo ? color(r.equipo) : "var(--raya)"}" ${r.puntos ? "data-puntos" : ""}><i></i><span class="cartel">${r.v}-${r.l}</span><p>${r.texto}<small>${r.reloj}</small></p></li>`).join("")}</ol></section>
      </div></div></div>`;
  },

  jugadas(cual = "") {
    const cuerpo = {
      "": () => `${estelar(deTipo("bien")[0])}<section class="bloque"><div class="clave"><div style="width:5rem">${medida({ lleno: 72, linea: 52 })}</div><p>Si el color pasa la línea, pagan de más.</p></div><ul class="lista">${deTipo("bien").slice(1).map(jugada).join("")}</ul></section>`,
      comparar: () => `<section class="bloque"><h2 class="solo-lector">Sirven si tu casa paga más</h2><p class="suave" style="max-width:48ch">Nadie las paga bien todavía. Sirven si tu casa paga más que el precio justo.</p><ul class="lista">${deTipo("mas").map(jugada).join("")}</ul></section>`,
      arriesgadas: () => `<section class="bloque"><h2 class="solo-lector">Arriesgadas de hoy</h2><p class="suave" style="max-width:48ch">Pagan 3 o más porque casi nunca salen. A la larga se pierde: juégalas solo por gusto.</p><ul class="lista">${deTipo("arriesgada").map(jugada).join("")}</ul></section>
        <section class="bloque" style="padding-top:2.5rem"><h2>Qué pasó con las de antes</h2><ul class="lista tramos">${TRAMOS.map((t) => `<li><h3>${t.nombre}</h3>${medida({ lleno: t.salieron, linea: t.salieron / (1 - t.perdida / 100) })}<p>Salieron ${t.salieron} de 100. Se perdieron ${t.perdida} de cada 100 apostados.</p></li>`).join("")}</ul></section>`,
      "tu-casa": () => `<section class="bloque"><label for="texto-casa"><span class="cartel" style="font-size:1.875rem">Pega lo que ofrece tu casa</span></label><textarea class="campo" id="texto-casa" rows="4">Pallisard más de 9.5 rebotes 2.05
Mensah más de 23.5 puntos 1.80
Strand más de 15.5 puntos 1.83
Valdivia más de 4.5 asistencias 1.28</textarea><button type="button" class="boton">Revisar estas 4</button><p class="suave chico">Te quedan 2 de 3 hoy. No guardamos lo que pegas.</p></section>
        <section class="bloque" style="padding-top:2.5rem"><h2>Una de cuatro paga bien</h2><ul class="lista">${[["p1", 2.05], ["p2", 1.8], ["p7", 1.83], ["m1", 1.28]].map(([id, paga]) => { const pick = PICKS.find((x) => x.id === id), { de100: sale, justa } = analizar(pick), bien = paga > justa * 1.02; return `<li class="jugada">${dorsal(pick.jugador)}<div><h3>${JUGADORES[pick.jugador].nombre}</h3><p class="que">${describir(pick)}</p></div><span class="cartel" style="font-size:2rem">${cuota(paga)}</span><div class="abajo">${medida({ lleno: sale, linea: 100 / paga, tono: color(JUGADORES[pick.jugador].equipo) })}<p><span>Sale ${sale} de 100</span><span class="${bien ? "bien" : "suave"}">${bien ? "Paga de más" : `Pide ${cuota(justa)} o más`}</span></p></div></li>`; }).join("")}</ul></section>`,
      aciertos: () => `<section class="bloque"><h2 style="font-size:clamp(3rem,13vw,6rem)">Salieron 55 de 100</h2>${medida({ lleno: 55, linea: 56, alta: true })}<p>Esperábamos 56. Van 87 que salieron y 72 que fallaron. Con L&nbsp;100 en cada una irías <b class="mal">perdiendo L&nbsp;310</b>.</p><p class="suave" style="max-width:52ch">Nuestro modelo solo, sin mirar los precios, perdió 6 de cada 100 apostados. Por eso el precio justo sale del mercado.</p></section>
        <section class="bloque" style="padding-top:2.5rem"><h2>Las últimas</h2><ul class="lista historial">${ULTIMAS.map(([dia, quien, que, paga, quedo, salio]) => `<li><span class="${salio ? "bien" : "mal"}">${salio ? SI : NO}<span class="solo-lector">${salio ? "Salió" : "Falló"}</span></span><div><h3>${que}</h3><p class="suave">${quien}, ${dia}. Quedó en ${quedo}.</p></div><span class="cartel" style="font-size:1.75rem">${cuota(paga)}</span></li>`).join("")}</ul></section>`,
    }[cual] ?? (() => "");
    return `<h1 class="solo-lector">Jugadas</h1><div class="dos"><div>${pestanas(cual)}${cuerpo()}</div><div class="lado"><div class="pegado">
      ${cual ? "" : `<section class="bloque"><h2>Quién paga más</h2><p class="suave">Pallisard, más de 9.5 rebotes. La línea es lo justo.</p><ul class="casas defensas">${Object.entries(CASAS).map(([casa, filas]) => [casa, filas.find((f) => f[0] === "pallisard")]).filter(([, f]) => f).map(([casa, f]) => { const n = Math.round((f[5] - 1) * 100); return `<li style="--c:${color("MIA")}"><b>${casa}</b><span class="eje"><i ${n < 0 ? "data-menos" : ""} style="--p:${Math.abs(n) * 5}"></i></span><span class="cartel ${n > 2 ? "bien" : ""}">${cuota(analizar(deTipo("bien")[0]).justa * f[5])}</span></li>`; }).join("")}</ul></section>`}
      <div class="solo-ancho">${tuyas()}</div></div></div></div>`;
  },

  mias() {
    return `<header class="cabeza"><h1>Mis jugadas</h1><p class="suave">${estado.boletas.length <= 3 ? `Sigues ${estado.boletas.length} de las 3 boletas del plan gratis.` : `Sigues ${estado.boletas.length} boletas.`}</p></header>
      <section class="bloque" style="padding-top:0"><div class="boletas">${estado.boletas.map((b) => { const e = estadoBoleta(b); return `<article class="boleta"><header><div><h2>${e.jugadas.length > 1 ? e.nombre ?? "Parlay" : "Jugada suelta"}</h2><p class="${e.resultado === "gana" ? "bien" : e.resultado === "pierde" ? "mal" : "suave"}">${resumenBoleta(e)}</p></div><p style="text-align:end"><span class="chico suave">Paga</span><br><span class="cartel">${cuota(b.cuota)}</span></p></header>${e.jugadas.map((j, i) => mia(j, `${b.id}-${i}`)).join("")}</article>`; }).join("")}</div></section>
      <section class="bloque" style="padding-top:2.5rem"><div class="pro"><p class="cartel">Mira qué tan probable va cada una, en vivo</p><a class="boton" data-suave href="#/cuenta">Ver Pro</a></div></section>`;
  },

  explorar() {
    const lista = Object.values(JUGADORES).filter((j) => j.vivo).sort((a, b) => b.vivo.pts - a.vivo.pts).slice(0, 10), tope = lista[0].vivo.pts;
    const defensas = [["GSW", 9], ["NYK", 6], ["LAL", 4], ["DEN", -3], ["BOS", -7], ["OKC", -11]];
    return `<header class="cabeza"><h1>Explorar</h1></header><div class="bloque" style="padding-top:0"><label class="solo-lector" for="busca">Busca un jugador o equipo</label><input class="campo" id="busca" type="search" placeholder="Busca un jugador o equipo"></div>
      <div class="parejas"><section class="bloque"><h2>Más puntos esta noche</h2><ol class="carrera">${lista.map((j) => `<li style="--c:${color(j.equipo)};--p:${(j.vivo.pts / tope) * 86}"><a href="#/jugador/${j.id}"><span class="tira"></span><span class="nom">${j.nombre}</span><span class="val">${numero(`l-${j.id}`, j.vivo.pts)}</span></a></li>`).join("")}</ol></section>
      <section class="bloque"><h2>A quién le anotan más los bases</h2><p class="suave">La línea es el promedio de la liga.</p><ul class="defensas">${defensas.map(([abrev, n]) => `<li style="--c:${color(abrev)}"><b>${EQUIPOS[abrev].nombre}</b><span class="eje"><i ${n < 0 ? "data-menos" : ""} style="--p:${Math.abs(n) * 4}"></i></span><span class="cartel">${n > 0 ? "+" : "−"}${Math.abs(n)} %</span></li>`).join("")}</ul></section></div>`;
  },

  jugador(id = "zuniga") {
    const j = JUGADORES[id] ?? JUGADORES.zuniga, p = partidoDe(j.id), diez = ultimosDiez(j.id, "pts"), linea = seguidas().find((s) => s.jugador === j.id && s.mercado === "pts")?.linea ?? Math.floor(j.media.pts) + 0.5;
    const tope = Math.max(...diez, linea) * 1.05, pasaron = diez.filter((n) => n > linea).length, suyas = PICKS.filter((x) => x.jugador === j.id);
    const [nombre, ...resto] = j.nombre.split(" "), datos = j.vivo ?? j.media;
    return `<section class="portada color" style="--c:${color(j.equipo)}"><span class="gigante" aria-hidden="true">${j.dorsal}</span>
        <div><p style="font-weight:700;margin-bottom:.75rem">${j.posicion} de ${EQUIPOS[j.equipo].nombre}. ${j.vivo ? (j.vivo.enCancha ? "Está en cancha." : "Está en la banca.") : `Juega a las ${p.hora}`}</p><h1>${nombre}<br>${resto.join(" ")}</h1></div>
        <div class="numeros">${[["pts", "puntos"], ["reb", "rebotes"], ["ast", "asistencias"]].map(([k, n]) => `<div>${numero(`j-${j.id}-${k}`, datos[k])}<span>${n}${j.vivo ? "" : " por partido"}</span></div>`).join("")}</div></section>
      <div class="dos"><section class="bloque"><h2>Pasó de ${linea} puntos en ${pasaron} de sus últimos 10</h2><div class="diez" style="--c:${color(j.equipo)}">${diez.map((n) => `<div class="${n > linea ? "si" : ""}" style="--h:${(n / tope) * 100}">${n}</div>`).join("")}<span style="--h:${(linea / tope) * 100}"></span></div></section>
      <div class="lado"><section class="bloque"><h2>${suyas.length ? "Sus jugadas de hoy" : "Ya no hay jugadas suyas"}</h2>${suyas.length ? `<ul class="lista angosta">${suyas.map(jugada).join("")}</ul>` : `<p class="suave">${j.vivo ? "Su partido ya empezó." : "Ningún precio pasa la línea."}</p>`}</section></div></div>`;
  },

  cuenta() {
    const filas = [["Marcadores y jugadores en vivo", "Todo", "Todo"], ["Aciertos y fallos", "Todo", "Todo"], ["Pagan de más", "1 al día", "Todas"], ["Si tu casa paga", "2 al día", "Todas"], ["Arriesgadas", "1 al día", "Todas"], ["Seguir en vivo", "3 a la vez", "Sin límite"], ["Probabilidad en vivo", "No", "Sí"], ["Revisar tu casa", "3 al día", "Sin límite"]];
    return `<div class="dos"><div><header class="cabeza"><h1>Tienes el plan gratis</h1><p class="suave">Pro quita los límites. No hace que las jugadas salgan más.</p></header>
      <section class="bloque" style="padding-top:0"><table class="planes"><thead><tr><th><span class="solo-lector">Qué incluye</span></th><th scope="col">Gratis</th><th scope="col">Pro</th></tr></thead><tbody>${filas.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody></table>
      <button type="button" class="boton">Pedir Pro</button><p class="suave chico">Se paga por transferencia y se activa a mano. No se renueva solo.</p></section></div>
      <div class="lado"><section class="bloque"><h2>Tu cuenta</h2><ul class="lista">${["Cambiar contraseña", "Claro u oscuro", "Salir"].map((x) => `<li><button type="button" style="width:100%;min-height:3.25rem;font-weight:650">${x}</button></li>`).join("")}</ul></section></div></div>`;
  },
};
