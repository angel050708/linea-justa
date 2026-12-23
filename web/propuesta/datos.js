/* Datos de ejemplo. Jugadores, resultados y precios inventados; las formas siguen docs/contrato.ts. */
const EQUIPOS = {
  DEN: { nombre: "Nuggets", ciudad: "Denver", color: "#0e2240", tinta: "#ffffff" },
  OKC: { nombre: "Thunder", ciudad: "Oklahoma City", color: "#007ac1", tinta: "#ffffff" },
  NYK: { nombre: "Knicks", ciudad: "Nueva York", color: "#1d428a", tinta: "#ffffff" },
  CLE: { nombre: "Cavaliers", ciudad: "Cleveland", color: "#860038", tinta: "#ffffff" },
  MIA: { nombre: "Heat", ciudad: "Miami", color: "#98002e", tinta: "#ffffff" },
  GSW: { nombre: "Warriors", ciudad: "Golden State", color: "#fdb927", tinta: "#000000" },
  PHX: { nombre: "Suns", ciudad: "Phoenix", color: "#29127a", tinta: "#ffffff" },
  LAL: { nombre: "Lakers", ciudad: "Los Ángeles", color: "#552583", tinta: "#ffffff" },
  BOS: { nombre: "Celtics", ciudad: "Boston", color: "#007a33", tinta: "#ffffff" },
  ORL: { nombre: "Magic", ciudad: "Orlando", color: "#0150b5", tinta: "#ffffff" },
};

const PARTIDOS = [
  { id: 1, visita: "DEN", local: "OKC", hora: "7:00 p. m.", estado: "en_vivo", periodo: 3, reloj: "2:31", ventajaLocal: 4.7,
    periodos: [[28, 30], [27, 25], [23, 27]] },
  { id: 2, visita: "NYK", local: "CLE", hora: "6:30 p. m.", estado: "en_vivo", periodo: 4, reloj: "3:42", ventajaLocal: -1.6,
    periodos: [[27, 24], [25, 29], [30, 26], [19, 20]] },
  { id: 3, visita: "MIA", local: "GSW", hora: "9:00 p. m.", estado: "programado", ventajaLocal: 3.3, periodos: [], bajas: "Sin Tomé Arrivillaga (MIA)" },
  { id: 4, visita: "PHX", local: "LAL", hora: "9:30 p. m.", estado: "programado", ventajaLocal: 1.8, periodos: [], bajas: "Sin bajas" },
  { id: 5, visita: "BOS", local: "ORL", hora: "5:30 p. m.", estado: "final", ventajaLocal: -5.1, periodos: [[31, 24], [26, 29], [27, 25], [28, 26]] },
];

/* id, nombre, equipo, posición, dorsal, promedios [pts, reb, ast], en vivo [min, pts, reb, ast, triples, metidos, tirados, faltas, en cancha] */
const JUGADORES = Object.fromEntries([
  ["baquedano", "Deshir Baquedano", "DEN", "Base", 4, [25.8, 5.1, 7.2], [29, 21, 4, 5, 2, 8, 15, 2, 1]],
  ["lindqvar", "Ozías Lindqvar", "DEN", "Alero", 21, [20.4, 6.3, 2.8], [28, 17, 5, 2, 3, 6, 13, 1, 1]],
  ["cantarero", "Bruno Cantarero", "DEN", "Pívot", 33, [15.1, 10.2, 2.1], [26, 12, 9, 1, 0, 6, 9, 3, 1]],
  ["osei", "Kelvo Osei-Banda", "DEN", "Escolta", 8, [14.0, 3.4, 3.3], [27, 11, 2, 3, 1, 4, 11, 2, 1]],
  ["maradiaga", "Ramsés Maradiaga", "DEN", "Alero", 17, [9.6, 4.4, 1.9], [22, 7, 3, 1, 1, 3, 6, 1, 1]],
  ["duarte", "Jarek Duarte", "DEN", "Escolta", 2, [8.2, 2.1, 1.6], [14, 6, 1, 1, 2, 2, 4, 0, 0]],
  ["okonjima", "Tadeo Okonjima", "DEN", "Pívot", 50, [5.3, 4.8, 0.7], [10, 4, 4, 0, 0, 2, 3, 2, 0]],
  ["zuniga", "Lázaro Zúñiga", "OKC", "Base", 7, [25.6, 3.6, 9.5], [29, 22, 3, 6, 3, 8, 15, 1, 1]],
  ["kollmar", "Nahúm Köllmar", "OKC", "Alero", 24, [19.8, 6.9, 2.7], [28, 16, 6, 3, 1, 7, 14, 2, 1]],
  ["voduyale", "Vasco Oduyale", "OKC", "Pívot", 13, [16.9, 9.4, 1.8], [27, 14, 8, 1, 0, 6, 10, 3, 1]],
  ["ferrault", "Quentin Ferrault", "OKC", "Escolta", 5, [14.2, 3.0, 4.6], [28, 12, 2, 4, 2, 4, 9, 1, 1]],
  ["whitlowe", "Teo Whitlowe", "OKC", "Alero", 11, [10.7, 3.8, 1.5], [21, 9, 3, 1, 3, 3, 7, 0, 1]],
  ["lagos", "Iván Lagos", "OKC", "Escolta", 30, [7.0, 1.9, 1.8], [14, 5, 1, 2, 1, 2, 5, 1, 0]],
  ["dragan", "Marlon Drăgan", "OKC", "Pívot", 44, [4.9, 4.1, 0.6], [9, 4, 3, 0, 0, 2, 2, 2, 0]],
  ["trochez", "Bruno Tróchez", "NYK", "Base", 1, [21.3, 3.2, 6.1], [37, 24, 3, 7, 4, 8, 17, 2, 1]],
  ["amador", "Silvio Amador", "NYK", "Alero", 15, [18.4, 6.0, 2.9], [36, 19, 6, 2, 2, 7, 15, 3, 1]],
  ["haldane", "Ozías Haldane", "NYK", "Alero", 23, [17.9, 7.7, 2.2], [35, 18, 8, 1, 3, 6, 13, 2, 1]],
  ["mbayo", "Kelvo Mbayo", "NYK", "Pívot", 55, [12.2, 9.9, 1.3], [32, 14, 10, 1, 0, 6, 9, 4, 1]],
  ["calderara", "Renzo Calderara", "NYK", "Escolta", 9, [11.5, 2.6, 3.0], [31, 12, 2, 4, 2, 4, 10, 1, 1]],
  ["fuchs", "Ilan Fuchs", "NYK", "Escolta", 12, [8.1, 1.8, 1.4], [17, 9, 1, 1, 3, 3, 6, 0, 0]],
  ["marchena", "Tito Marchena", "NYK", "Pívot", 41, [4.4, 3.9, 0.5], [12, 5, 4, 0, 0, 2, 3, 3, 0]],
  ["stokvar", "Marlon Stokvar", "CLE", "Pívot", 32, [22.7, 9.1, 2.6], [36, 26, 7, 2, 1, 11, 18, 3, 1]],
  ["ekholm", "Damir Ekholm", "CLE", "Base", 10, [20.6, 3.7, 7.4], [37, 21, 3, 8, 3, 8, 19, 2, 1]],
  ["pineda", "Joran Pineda", "CLE", "Alero", 6, [15.8, 5.2, 2.0], [34, 17, 5, 2, 3, 6, 12, 1, 1]],
  ["brandao", "Isak Brandão", "CLE", "Escolta", 3, [14.9, 3.1, 3.5], [33, 15, 2, 3, 3, 5, 13, 2, 1]],
  ["vukas", "Nelo Vukas", "CLE", "Alero", 18, [9.9, 5.5, 1.1], [27, 11, 5, 1, 1, 4, 8, 4, 1]],
  ["ibarra", "Cruz Ibarra", "CLE", "Escolta", 14, [6.6, 1.7, 1.9], [15, 6, 1, 2, 2, 2, 5, 0, 0]],
  ["kessie", "Abdou Kessie", "CLE", "Pívot", 45, [3.8, 3.5, 0.3], [8, 3, 3, 0, 0, 1, 2, 1, 0]],
  ["pallisard", "Teo Pallisard", "MIA", "Pívot", 22, [14.8, 9.3, 2.0]],
  ["izaguirre", "Marlon Izaguirre", "MIA", "Escolta", 16, [18.6, 4.2, 4.4]],
  ["valdivia", "Iker Valdivia", "GSW", "Base", 30, [26.9, 4.5, 6.3]],
  ["achebe", "Soren Achebe", "GSW", "Alero", 19, [13.1, 6.8, 2.2]],
  ["mensah", "Dario Mensah", "PHX", "Escolta", 27, [24.1, 5.0, 4.9]],
  ["perdomo", "Luka Perdomo", "PHX", "Base", 0, [13.7, 3.1, 7.9]],
  ["arriaga", "Noel Arriaga", "LAL", "Alero", 25, [21.8, 7.6, 6.9]],
  ["strand", "Kofi Strand", "LAL", "Pívot", 35, [15.9, 11.1, 1.7]],
].map(([id, nombre, equipo, posicion, dorsal, [pts, reb, ast], vivo]) => [id, {
  id, nombre, equipo, posicion, dorsal, media: { pts, reb, ast, fg3: Math.max(0.4, pts / 9) },
  vivo: vivo && Object.fromEntries(["min", "pts", "reb", "ast", "fg3", "metidos", "tirados", "faltas", "enCancha"].map((clave, i) => [clave, vivo[i]])),
}]));

/* Lo que pasa mientras miras: partido, periodo, reloj, equipo, texto, efectos por jugador. */
const canasta = (id, pts, asiste) => [[id, { pts, metidos: 1, tirados: 1, ...(pts === 3 && { fg3: 1 }) }], ...(asiste ? [[asiste, { ast: 1 }]] : [])];
const GUION = [
  [1, 3, "2:14", "OKC", "Zúñiga entra y encesta. Pase de Köllmar", canasta("zuniga", 2, "kollmar")],
  [2, 4, "3:21", "CLE", "Ekholm empata desde media distancia", canasta("ekholm", 2)],
  [1, 3, "1:52", "DEN", "Triple de Lindqvar. Pase de Baquedano", canasta("lindqvar", 3, "baquedano")],
  [2, 4, "3:02", "NYK", "Triple de Haldane desde la esquina. Pase de Tróchez", canasta("haldane", 3, "trochez")],
  [1, 3, "1:30", "DEN", "Falla Oduyale. Rebote de Cantarero", [["voduyale", { tirados: 1 }], ["cantarero", { reb: 1 }]]],
  [2, 4, "2:41", "CLE", "Falla Pineda. Rebote en ataque de Stokvar", [["pineda", { tirados: 1 }], ["stokvar", { reb: 1 }]]],
  [1, 3, "1:12", "DEN", "Baquedano encesta en penetración", canasta("baquedano", 2)],
  [2, 4, "2:38", "CLE", "Stokvar la mete debajo del aro", canasta("stokvar", 2)],
  [1, 3, "0:48", "OKC", "Triple de Zúñiga. Pase de Ferrault", canasta("zuniga", 3, "ferrault")],
  [2, 4, "2:10", "NYK", "Tróchez encesta con la mano izquierda", canasta("trochez", 2)],
  [1, 3, "0:20", "DEN", "Osei-Banda encesta. Pase de Baquedano", canasta("osei", 2, "baquedano")],
  [2, 4, "1:47", "CLE", "Triple de Brandão. Empatados otra vez", canasta("brandao", 3, "ekholm")],
  [1, 4, "11:38", "OKC", "Triple de Whitlowe para abrir el cuarto", canasta("whitlowe", 3, "zuniga")],
  [2, 4, "1:20", "CLE", "Falla Amador. Rebote de Stokvar", [["amador", { tirados: 1 }], ["stokvar", { reb: 1 }]]],
  [1, 4, "11:10", "DEN", "Duarte encesta en contragolpe", canasta("duarte", 2)],
  [2, 4, "0:58", "CLE", "Stokvar encesta de gancho", canasta("stokvar", 2, "ekholm")],
  [1, 4, "10:44", "OKC", "Köllmar encesta desde la línea de fondo", canasta("kollmar", 2, "lagos")],
  [2, 4, "0:33", "NYK", "Triple de Tróchez. Knicks arriba por uno", canasta("trochez", 3)],
  [1, 4, "10:21", "DEN", "Triple de Baquedano", canasta("baquedano", 3)],
  [2, 4, "0:08", "NYK", "Haldane mete los dos tiros libres", [["haldane", { pts: 2 }]]],
  [1, 4, "9:58", "OKC", "Oduyale la hunde. Pase de Zúñiga", canasta("voduyale", 2, "zuniga")],
  [2, 4, "0:02", "CLE", "Falla Mbayo desde la línea. Rebote de Stokvar", [["stokvar", { reb: 1 }]]],
  [2, 4, "0:00", null, "Final en Cleveland", [], "final"],
];
/* Lo que ya había pasado al abrir la app, de lo más nuevo a lo más viejo. */
const JUGADAS_PREVIAS = {
  1: [["2:49", "OKC", "Ferrault mete dos tiros libres", 78, 82], ["3:05", "DEN", "Pérdida de Osei-Banda", 78, 80], ["3:22", "DEN", "Triple de Lindqvar", 78, 80, 3],
    ["3:41", "OKC", "Zúñiga encesta en penetración", 75, 80, 2], ["4:02", "DEN", "Cantarero la mete debajo del aro", 75, 78, 2], ["4:20", "OKC", "Falta de Oduyale, la tercera", 73, 78], ["4:37", "OKC", "Triple de Zúñiga. Pase de Köllmar", 73, 78, 3]],
  2: [["3:58", "NYK", "Tróchez encesta en contragolpe", 101, 99, 2], ["4:16", "CLE", "Stokvar mete uno de dos tiros libres", 99, 99], ["4:31", "NYK", "Falta de Mbayo, la cuarta", 99, 98], ["4:50", "CLE", "Triple de Pineda", 99, 98, 3], ["5:12", "NYK", "Amador encesta", 99, 95, 2]],
};

const BOLETAS = [
  { id: "b1", nombre: "Parlay del martes", cuota: 5.4, jugadas: [
    { jugador: "zuniga", mercado: "pts", lado: "mas", linea: 26.5 }, { jugador: "trochez", mercado: "pts", lado: "mas", linea: 19.5 }, { jugador: "baquedano", mercado: "ast", lado: "mas", linea: 6.5 }] },
  { id: "b2", cuota: 1.9, jugadas: [{ jugador: "stokvar", mercado: "reb", lado: "menos", linea: 9.5 }] },
  { id: "b3", cuota: 1.55, jugadas: [{ partido: 1, equipo: "OKC", mercado: "ganador" }] },
];

/* media: lo que se espera de él hoy. sobre: cuánto paga la casa respecto de lo justo. */
const PICKS = [
  { id: "p1", tipo: "bien", jugador: "pallisard", mercado: "reb", lado: "mas", linea: 9.5, media: 10.6, casa: "Casa Norte", sobre: 1.07, porque: ["GSW es de los tres equipos que más rebotes regalan a los pívots.", "Sin Arrivillaga jugaría unos 34 minutos, cuatro más de lo normal."] },
  { id: "p2", tipo: "bien", jugador: "mensah", mercado: "pts", lado: "mas", linea: 23.5, media: 25.4, casa: "Kalshi", sobre: 1.06, porque: ["Lleva cinco partidos tirando más de 19 veces."] },
  { id: "p3", tipo: "bien", jugador: "perdomo", mercado: "ast", lado: "mas", linea: 7.5, media: 8.3, casa: "Casa Sur", sobre: 1.05, porque: ["LAL deja pasar muchas asistencias a los bases."] },
  { id: "p4", tipo: "bien", jugador: "achebe", mercado: "reb", lado: "menos", linea: 7.5, media: 6.6, casa: "Polymarket", sobre: 1.05, porque: ["Comparte los rebotes con dos pívots."] },
  { id: "p5", tipo: "bien", jugador: "arriaga", mercado: "ast", lado: "mas", linea: 6.5, media: 7.2, casa: "Kalshi", sobre: 1.04, porque: ["El partido se espera rápido."] },
  { id: "p6", tipo: "bien", jugador: "izaguirre", mercado: "pts", lado: "menos", linea: 19.5, media: 18.1, casa: "Casa Norte", sobre: 1.04, porque: ["Jugó anoche y viene de viaje."] },
  { id: "p7", tipo: "bien", jugador: "strand", mercado: "pts", lado: "mas", linea: 15.5, media: 16.8, casa: "Casa Sur", sobre: 1.04, porque: ["PHX concede 12 % más de lo normal a los pívots."] },
  { id: "m1", tipo: "mas", jugador: "valdivia", mercado: "ast", lado: "mas", linea: 4.5, media: 6.4, casa: "Casa Norte", sobre: 0.95, porque: ["Pasó de 4 asistencias en 8 de sus últimos 10."] },
  { id: "m2", tipo: "mas", jugador: "strand", mercado: "reb", lado: "mas", linea: 8.5, media: 11.3, casa: "Casa Sur", sobre: 0.94, porque: ["Pasó de 8 rebotes en 8 de sus últimos 10."] },
  { id: "m3", tipo: "mas", jugador: "arriaga", mercado: "pts", lado: "menos", linea: 25.5, media: 21.2, casa: "Kalshi", sobre: 0.96, porque: ["Su promedio está cuatro puntos abajo de la línea."] },
  { id: "m4", tipo: "mas", jugador: "izaguirre", mercado: "reb", lado: "menos", linea: 5.5, media: 4.1, casa: "Casa Norte", sobre: 0.95, porque: ["Casi no entra por rebotes."] },
  { id: "a1", tipo: "arriesgada", jugador: "mensah", mercado: "pts", lado: "mas", linea: 31.5, media: 25.4, casa: "Casa Sur", sobre: 0.98, porque: ["Pasó de 31 en 2 de sus últimos 10."] },
  { id: "a2", tipo: "arriesgada", jugador: "pallisard", mercado: "reb", lado: "mas", linea: 13.5, media: 10.6, casa: "Kalshi", sobre: 0.97, porque: ["Pasó de 13 en 2 de sus últimos 10."] },
  { id: "a3", tipo: "arriesgada", jugador: "perdomo", mercado: "ast", lado: "mas", linea: 11.5, media: 8.3, casa: "Casa Norte", sobre: 0.96, porque: ["Pasó de 11 en 1 de sus últimos 10."] },
  { id: "a4", tipo: "arriesgada", jugador: "valdivia", mercado: "pts", lado: "mas", linea: 38.5, media: 27.6, casa: "Polymarket", sobre: 0.95, porque: ["Pasó de 38 una vez en sus últimos 10."] },
];

/* Lo que paga cada casa cubierta, respecto de lo justo. */
const CASAS = {
  "Casa Norte": [["pallisard", "reb", "mas", 9.5, 10.6, 1.07], ["izaguirre", "pts", "menos", 19.5, 18.1, 1.04], ["mensah", "pts", "mas", 23.5, 25.4, 0.97], ["strand", "reb", "mas", 10.5, 11.3, 0.95], ["valdivia", "ast", "mas", 4.5, 6.4, 0.93]],
  "Casa Sur": [["perdomo", "ast", "mas", 7.5, 8.3, 1.05], ["strand", "pts", "mas", 15.5, 16.8, 1.04], ["valdivia", "pts", "mas", 26.5, 27.6, 0.98], ["pallisard", "reb", "mas", 9.5, 10.6, 0.96], ["arriaga", "ast", "mas", 6.5, 7.2, 0.94]],
  "Kalshi": [["mensah", "pts", "mas", 23.5, 25.4, 1.06], ["arriaga", "ast", "mas", 6.5, 7.2, 1.04], ["pallisard", "reb", "mas", 9.5, 10.6, 1.01], ["achebe", "reb", "menos", 7.5, 6.6, 0.98], ["izaguirre", "pts", "menos", 19.5, 18.1, 0.97]],
};

/* Qué pasó antes con las que pagaban parecido (contra_mercado.tramos). */
const TRAMOS = [
  { nombre: "Pagaban de 3 a 5", salieron: 25, perdida: 5 },
  { nombre: "Pagaban de 5 a 10", salieron: 13, perdida: 9 },
  { nombre: "Pagaban más de 10", salieron: 6, perdida: 18 },
];

/* Aciertos: día, jugador, jugada, cuánto pagaba, en cuánto quedó y si salió. */
const ULTIMAS = [
  ["lunes 21", "Kofi Strand", "Más de 10.5 rebotes", 1.88, 13, true],
  ["lunes 21", "Noel Arriaga", "Más de 6.5 asistencias", 1.95, 5, false],
  ["lunes 21", "Damir Ekholm", "Menos de 21.5 puntos", 1.82, 17, true],
  ["domingo 20", "Iker Valdivia", "Más de 26.5 puntos", 1.91, 24, false],
  ["domingo 20", "Vasco Oduyale", "Más de 8.5 rebotes", 1.76, 11, true],
  ["domingo 20", "Joran Pineda", "Menos de 5.5 rebotes", 1.84, 4, true],
];
