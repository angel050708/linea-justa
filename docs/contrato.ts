// Contrato entre la API (motor/motor/api) y la web. Si cambia algo aquí, cambia en los dos lados.
// Base interna: http://api:8000/v1  Cabecera obligatoria: X-Clave-Interna
// Fechas "YYYY-MM-DD" = día del partido en hora del Este. Instantes en ISO 8601 UTC. Cuotas en decimal. Probabilidades 0..1.

export type Estadistica = "pts" | "reb" | "ast" | "fg3" | "stl" | "blk" | "tov" | "pra" | "pr" | "pa" | "ra";
export type MercadoPartido = "ganador" | "handicap" | "total";
export type Mercado = Estadistica | MercadoPartido;
/** Props y total: mas/menos. Ganador y hándicap: local/visita (la línea del hándicap es la del lado elegido). */
export type Lado = "mas" | "menos" | "local" | "visita";
export type Posicion = "G" | "F" | "C";
export type EstadoJugador = "disponible" | "probable" | "dudoso" | "improbable" | "fuera";
export type Resultado = "pendiente" | "gana" | "pierde" | "nula";

export interface Equipo { id: number; abrev: string; nombre: string; ciudad: string; color: string; colorAlt: string }
export interface JugadorBreve { id: number; nombre: string; posicion: Posicion; equipoId: number; /** Texto: "0" y "00" son distintos. Nulo si no está en una plantilla. */ dorsal: string | null }

// GET /estado
export interface Estado {
  ultimaCorrida: { inicio: string; fin: string | null; estado: "ok" | "error" | "en_curso" } | null;
  proximaCorrida: string | null;
  versionModelo: string | null;
  entrenadoEn: string | null;
  datosHasta: string | null;
  propsConCuotas: boolean;
  /** Última captura de precios. Se revisan cada 30 minutos entre las 11:00 y las 23:00 del Este. */
  cuotasActualizadas: string | null;
  fuentes: { nombre: string; actualizada: string | null }[];
}

// GET /jornada?fecha=YYYY-MM-DD  (sin fecha: la próxima con partidos)
export interface Jornada { fecha: string; fechas: string[]; partidos: PartidoResumen[] }
export interface PartidoResumen {
  id: number; inicio: string; estado: "programado" | "en_juego" | "final"; local: Equipo; visita: Equipo;
  marcador: { local: number; visita: number } | null;
  proyeccion: ProyeccionPartido | null;
  mercado: LineaMercado | null;
  bajas: { local: number; visita: number };
}
export interface ProyeccionPartido {
  puntosLocal: number; puntosVisita: number; margen: number; total: number;
  sigmaMargen: number; sigmaTotal: number; probLocal: number; ritmo: number;
  /** Con el mercado incorporado. Es con lo que se evalúan las jugadas. Nulo si no hay precios. */
  final: { margen: number; total: number; probLocal: number } | null;
}
export interface LineaMercado { handicapLocal: number | null; total: number | null; cuotaLocal: number | null; cuotaVisita: number | null; probLocalSinMargen: number | null }

// GET /partidos/{id}
export interface PartidoDetalle extends PartidoResumen {
  equipos: { local: PerfilEquipo; visita: PerfilEquipo };
  lesiones: Lesion[];
  proyecciones: Proyeccion[];
  picks: Pick[];
}
export interface PerfilEquipo {
  equipoId: number; victorias: number; derrotas: number; ofensiva: number; defensiva: number; ritmo: number;
  puestoOfensiva: number; puestoDefensiva: number; diasDescanso: number | null; ultimos: ("G" | "P")[];
  defensa: DefensaPosicion[];
}
export interface Lesion { jugador: JugadorBreve; estado: EstadoJugador; motivo: string | null; minutosPromedio: number | null; actualizado: string }

export interface Proyeccion {
  partidoId: number; jugador: JugadorBreve; rivalId: number; esLocal: boolean; estadistica: Estadistica;
  media: number; minutos: number; estadoJugador: EstadoJugador; probJugar: number;
  /** pmf[k] = P(valor = k). Suma 1. Es la distribución FINAL: si hay precios reales, la del mercado con un ajuste pequeño del modelo. */
  pmf: number[];
  /** true si pmf ya incluye precios reales. Con false es solo el modelo: conviene decirlo, porque solo pierde contra el mercado. */
  conMercado: boolean;
  /** Lo que diría el modelo sin mirar el mercado. */
  mediaModelo: number;
  lineaReferencia: number; probMas: number;
  promedioTemporada: number; promedio10: number;
  factores: Factor[];
}
/** Efecto multiplicativo aproximado de un grupo de variables sobre la media (1.06 = la sube 6 %). */
export interface Factor { clave: "forma" | "minutos" | "rival" | "ritmo" | "bajas" | "historial" | "contexto"; efecto: number; texto: string }

// GET /picks?fecha=
export interface PicksDia { fecha: string; picks: Pick[]; bloqueados: { valor: number; referencia: number; arriesgado: number }; tramos: TramoRiesgo[] }
/** Qué pasó con las jugadas que pagaban entre desde y hasta, en precios reales pasados. roi -0.12 = perdió 12 de cada 100. */
export interface TramoRiesgo { desde: number; hasta: number | null; jugadas: number; salieron: number; roi: number }
export interface Pick {
  id: number; partidoId: number; inicio: string; enfrentamiento: string; jugador: JugadorBreve | null; equipoId: number | null;
  mercado: Mercado; lado: Lado; linea: number | null;
  /** valor = una casa paga más que el precio justo. referencia = nadie lo paga aún: solo sirve si tu casa paga cuotaMinima o más. */
  /** arriesgado = paga 3 o más: sale pocas veces y a la larga pierde. Se muestra con su historia (PicksDia.tramos). */
  tipo: "valor" | "referencia" | "arriesgado";
  probModelo: number; probMercado: number | null; probFinal: number;
  cuota: number | null; casa: string | null; cuotaJusta: number; cuotaMinima: number;
  ev: number | null; fraccionBanca: number | null; confianza: 1 | 2 | 3;
  razones: string[]; resultado: Resultado; valorReal: number | null; clv: number | null;
}

// GET /parlays?fecha=
export interface ParlaysDia { fecha: string; parlays: Parlay[]; bloqueados: number }
export interface Parlay {
  id: number; perfil: "conservador" | "equilibrado" | "agresivo" | "mismo_partido" | "por_cuota"; nombre: string;
  patas: Pick[]; probConjunta: number; probIndependiente: number; cuotaJusta: number; cuotaMinima: number;
  cuota: number | null; ev: number | null; resultado: Resultado;
  /** Lo que el usuario quería que pagara (2, 3, 5, 10). Nulo en los que no se arman por cuota. */
  cuotaObjetivo: number | null; casa: string | null;
}

// ---------- Cuotas ----------
/** kalshi y polymarket son bolsas: la gente se compra y vende entre sí. Su cuota ya trae la comisión descontada. */
export interface Casa { id: string; nombre: string; tipo: "bolsa" | "casa"; lineas: number }
export interface PrecioCasa {
  casa: string; cuota: number;
  /** Primera cuota que vimos para esta misma jugada. */
  apertura: number | null;
  /** Dólares que se pueden apostar a este precio. Nulo si la casa no lo publica. */
  disponible: number | null;
  actualizada: string;
}
/** Un lado de una línea, con lo que paga cada casa y lo que opina el modelo. */
export interface LineaCuota {
  partidoId: number; inicio: string; enfrentamiento: string; jugador: JugadorBreve | null; equipoId: number | null;
  mercado: Mercado; lado: Lado; linea: number | null;
  precios: PrecioCasa[]; // de mejor a peor
  probModelo: number; probMercado: number | null; probFinal: number; cuotaMinima: number;
  /** EV y Kelly con el mejor precio. */
  ev: number; fraccionBanca: number;
  /** Cambio de la probabilidad del mercado desde la apertura. +0.04 = el dinero se movió hacia este lado. */
  movimiento: number | null;
}
// GET /cuotas?fecha=&partidoId=&jugadorId=&mercado=&casa=&cuotaMin=&cuotaMax=&evMin=&orden=ev|probabilidad|cuota&limite=(1..200)&desde=
export interface Cuotas { fecha: string; actualizada: string | null; casas: Casa[]; total: number; lineas: LineaCuota[]; /** Líneas que el plan no deja ver. */ bloqueadas: number }

// POST /lineas/evaluar  El usuario pega el texto de su casa de apuestas. No se guarda.
export interface PeticionLineas { fecha: string | null; texto: string } // máx. 8000 caracteres y 120 renglones
export interface LineaPropia {
  texto: string; partidoId: number; enfrentamiento: string; jugador: JugadorBreve | null; equipoId: number | null; mercado: Mercado; lado: Lado; linea: number | null; cuota: number;
  probModelo: number; probMercado: number | null; probFinal: number; cuotaMinima: number; ev: number; fraccionBanca: number;
}
export interface LineasEvaluadas { lineas: LineaPropia[]; noReconocidas: { texto: string; motivo: string }[] }

// POST /parlay/sugerir  "Quiero uno que pague X". Con candidatas usa solo esas jugadas y cuotas (las de su casa).
export interface PataCuota { partidoId: number; jugadorId: number | null; mercado: Mercado; lado: Lado; linea: number | null; cuota: number }
export interface PeticionSugerencia { fecha: string | null; cuotaObjetivo: number; patasMax: number; casa: string | null; candidatas: PataCuota[] | null }
export interface ParlaySugerido {
  patas: (PataCuota & { jugador: JugadorBreve | null; equipoId: number | null; enfrentamiento: string; inicio: string; prob: number })[];
  cuota: number; probConjunta: number; probIndependiente: number; cuotaMinima: number; ev: number; fraccionBanca: number; casa: string | null;
}
/** Hasta 3, de mayor a menor EV. mensaje explica por qué no hay o por qué ninguno conviene. */
export interface Sugerencias { cuotaObjetivo: number; opciones: ParlaySugerido[]; mensaje: string | null }

// GET /jugadores?buscar=texto  -> JugadorBreve[] (máx. 20)
// GET /jugadores/{id}
export interface JugadorDetalle {
  jugador: JugadorBreve; equipo: Equipo; estado: EstadoJugador; motivo: string | null;
  temporada: PromediosJugador; ultimos10: PromediosJugador; casa: PromediosJugador; fuera: PromediosJugador;
  partidos: PartidoJugador[];
  rivales: { equipoId: number; juegos: number; promedios: PromediosJugador }[];
  proximas: Proyeccion[];
}
export interface PromediosJugador { juegos: number; min: number; pts: number; reb: number; ast: number; fg3: number; stl: number; blk: number; tov: number; usoPct: number; tsPct: number }
export interface PartidoJugador { partidoId: number; fecha: string; rivalId: number; esLocal: boolean; titular: boolean; min: number; pts: number; reb: number; ast: number; fg3: number; stl: number; blk: number; tov: number }

// GET /defensa?ventana=temporada|15
export interface TablaDefensa { ventana: "temporada" | "15"; equipos: Equipo[]; filas: DefensaPosicion[] }
/** indice: 1.08 = concede 8 % más que la media de la liga a esa posición. puesto 1 = la que más concede. */
export interface DefensaPosicion { equipoId: number; posicion: Posicion | "todas"; estadistica: "pts" | "reb" | "ast" | "fg3" | "stl" | "blk"; concede: number; indice: number; puesto: number }

// GET /lideres?estadistica=pts  -> mejores por media proyectada y por temporada
export interface Lideres { estadistica: Estadistica; filas: { jugador: JugadorBreve; valor: number; porMinuto36: number; juegos: number }[] }

// GET /rendimiento
export interface Rendimiento {
  /** El modelo contra precios reales de Kalshi en partidos que no había visto. */
  contraMercado: ContraMercado | null;
  validacion: { version: string; temporadas: string[]; porEstadistica: MetricaEstadistica[]; calibracion: PuntoCalibracion[]; partido: MetricaPartido | null } | null;
  registro: { liquidados: number; aciertos: number; tasa: number | null; esperada: number | null; unidades: number | null; roi: number | null; clvMedio: number | null; porMercado: { mercado: Mercado; liquidados: number; aciertos: number; esperada: number }[]; serie: { fecha: string; aciertos: number; total: number; unidades: number | null }[] };
}
export interface MetricaEstadistica { estadistica: Estadistica; muestras: number; mae: number; maeTemporada: number; maeUltimos10: number; maeMultiplicativo: number; logLoss: number; logLossBase: number; errorCalibracion: number }
export interface PuntoCalibracion { estadistica: Estadistica | "todas"; predicha: number; observada: number; muestras: number }
export interface ContraMercado {
  desde: string; hasta: string; partidos: number; mercados: number;
  /** logLoss: menor es mejor. peso: cuánto cuenta el modelo al mezclar (0 = solo mercado). */
  porMercado: { mercado: Mercado; muestras: number; logLossModelo: number; logLossMercado: number; logLossMezcla: number; peso: number }[];
  /** Apostar 1 unidad a todo lo que superaba ese EV, pagando comisión. error = error estándar del ROI. */
  estrategia: { evMinimo: number; apuestas: number; aciertos: number; unidades: number; roi: number; error: number }[];
}
export interface MetricaPartido { juegos: number; maeMargen: number; maeTotal: number; logLossGanador: number; aciertoGanador: number }

// POST /parlay/evaluar
export interface PeticionParlay { patas: { partidoId: number; jugadorId: number | null; mercado: Mercado; lado: Lado; linea: number | null }[]; cuota: number | null }
export interface EvaluacionParlay { patas: { prob: number }[]; probConjunta: number; probIndependiente: number; correlacion: number; cuotaJusta: number; cuotaMinima: number; ev: number | null; fraccionBanca: number | null }

// POST /escenario  Recalcula un partido con otras bajas. No guarda nada.
export interface PeticionEscenario { partidoId: number; fuera: number[]; juegan: number[] }
export interface RespuestaEscenario { partidoId: number; proyeccion: ProyeccionPartido; proyecciones: Proyeccion[] }

// ---------- En vivo ----------
export type EstadoVivo = "programado" | "en_vivo" | "descanso" | "final";
// GET /vivo?fecha=  Se puede consultar cada 15 s; cambia solo si actualizado cambia.
export interface Vivo { fecha: string; actualizado: string | null; partidos: PartidoVivo[] }
export interface PartidoVivo {
  partidoId: number; inicio: string; local: Equipo; visita: Equipo; estado: EstadoVivo;
  periodo: number; /** "7:24", o vacío. */ reloj: string; marcador: { local: number; visita: number } | null;
  posesion: "local" | "visita" | null; ultimaJugada: string | null;
  /** Probabilidad de que gane el local con el marcador y el tiempo actuales. */
  probLocal: number | null; probLocalInicial: number | null;
  /** El dato llega con retraso o dejó de llegar. */
  atrasado: boolean;
  destacados: JugadorVivo[]; // los 2 con más puntos de cada equipo
}
export interface JugadorVivo {
  jugador: JugadorBreve; enCancha: boolean | null; titular: boolean; min: number; pts: number; reb: number; ast: number; fg3: number;
  stl: number; blk: number; tov: number; faltas: number; tirosMetidos: number; tirosIntentados: number;
  /** Con cuánto terminaría, según lo que lleva y lo que falta. */
  proyeccion: { pts: number; reb: number; ast: number; fg3: number } | null;
}
// GET /vivo/{partidoId}
export interface PartidoVivoDetalle extends PartidoVivo {
  jugadores: JugadorVivo[]; porPeriodo: { periodo: number; local: number; visita: number }[];
  jugadas: { orden: number; periodo: number; reloj: string; texto: string; local: number; visita: number; equipoId: number | null }[]; // últimas 60, la más nueva primero
}
// GET /seguidas   POST /seguidas {jugadas: PataCuota[] (1..8), nombre: string | null, cuota: number | null (lo que paga de verdad; null = el producto)}   DELETE /seguidas/{id}
/** Lo que la persona sigue. Varias jugadas en una boleta = parlay. */
export interface Boleta {
  id: number; nombre: string | null; creada: string; cuota: number; resultado: Resultado;
  probInicial: number; /** Solo Pro; en gratis es null. */ probAhora: number | null; jugadas: JugadaSeguida[];
}
export interface JugadaSeguida {
  partidoId: number; enfrentamiento: string; inicio: string; estado: EstadoVivo; periodo: number; reloj: string;
  jugador: JugadorBreve | null; equipoId: number | null; mercado: Mercado; lado: Lado; linea: number | null; cuota: number;
  /** Lo que lleva (o el margen del lado elegido, o el total del partido). */
  actual: number | null; probInicial: number; probAhora: number | null; resultado: Resultado;
}
export interface Seguidas { boletas: Boleta[]; maximo: number | null }

// ---------- Cuentas ----------
// Además de X-Clave-Interna, la web manda X-Sesion (token de la persona) y X-Ip. Sin sesión válida: 401 sin_sesion.
export type Plan = "gratis" | "pro";
export interface Usuario { id: number; usuario: string; nombre: string; correo: string | null; rol: "persona" | "dueno"; plan: Plan; proHasta: string | null; creado: string }
// POST /cuentas/entrar {usuario, clave}            -> Sesion      (usuario = nombre de usuario o correo)
// POST /cuentas/registrar {usuario, nombre, correo, clave, invitacion, mayorDeEdad: true} -> Sesion
// GET  /cuentas/registro -> { modo: "cerrado" | "invitacion" | "abierto" }     (sin sesión)
// GET  /cuentas/yo -> Cuenta     POST /cuentas/salir     POST /cuentas/clave {actual, nueva} -> Sesion nueva; cierra todas las demás     POST /cuentas/borrar {clave}
export interface Sesion { token: string; vence: string; usuario: Usuario }
export interface Cuenta { usuario: Usuario; usoHoy: UsoDiario[] }
export interface UsoDiario { funcion: "tu_casa" | "sugerir" | "escenario" | "seguir"; usados: number; /** null = sin límite */ limite: number | null }
// Solo dueño (403 si no): GET /admin/personas?buscar=&desde= -> Personas   POST /admin/pro {usuarioId, dias (1..400), referencia}
// POST /admin/suspender {usuarioId, suspendida}   POST /admin/invitaciones {usos (1..500), diasPro (0..90), vence}   GET /admin/invitaciones
export interface Personas { total: number; pro: number; personas: (Usuario & { suspendida: boolean; ultimaVisita: string | null })[] }
export interface Invitacion { codigo: string; usos: number; usados: number; diasPro: number; vence: string | null; creada: string }
// 402 requiere_pro: la función es de Pro. 429 limite_diario: se acabaron los usos gratis de hoy.

// Errores: { "error": { "codigo": string, "mensaje": string } } con 400, 401, 404, 422, 429 o 503.
