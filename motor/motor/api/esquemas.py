"""Modelos del contrato (docs/contrato.ts). En Python van en snake_case; en JSON, en camelCase."""

from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel

from motor.mercado.texto import MAX_CARACTERES, MAX_RENGLONES

Estadistica = Literal["pts", "reb", "ast", "fg3", "stl", "blk", "tov", "pra", "pr", "pa", "ra"]
Mercado = Estadistica | Literal["ganador", "handicap", "total"]
Lado = Literal["mas", "menos", "local", "visita"]
Posicion = Literal["G", "F", "C"]
EstadoJugador = Literal["disponible", "probable", "dudoso", "improbable", "fuera"]
Resultado = Literal["pendiente", "gana", "pierde", "nula"]
Perfil = Literal["conservador", "equilibrado", "agresivo", "mismo_partido", "por_cuota"]
Orden = Literal["ev", "probabilidad", "cuota"]
Ventana = Literal["temporada", "15"]

Id = Annotated[int, Field(ge=1, le=2**53)]


class Salida(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, validate_by_name=True, validate_by_alias=True)


class Entrada(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", allow_inf_nan=False)


class Equipo(Salida):
    id: int
    abrev: str
    nombre: str
    ciudad: str
    color: str
    color_alt: str


class JugadorBreve(Salida):
    id: int
    nombre: str
    posicion: Posicion
    equipo_id: int
    dorsal: str | None


class Corrida(Salida):
    inicio: datetime
    fin: datetime | None
    estado: Literal["ok", "error", "en_curso"]


class Fuente(Salida):
    nombre: str
    actualizada: str | None


class Estado(Salida):
    ultima_corrida: Corrida | None
    proxima_corrida: datetime | None
    version_modelo: str | None
    entrenado_en: datetime | None
    datos_hasta: date | None
    props_con_cuotas: bool
    cuotas_actualizadas: datetime | None
    fuentes: list[Fuente]


class Marcador(Salida):
    local: int
    visita: int


class ProyeccionFinal(Salida):
    margen: float
    total: float
    prob_local: float


class ProyeccionPartido(Salida):
    puntos_local: float
    puntos_visita: float
    margen: float
    total: float
    sigma_margen: float
    sigma_total: float
    prob_local: float
    ritmo: float
    final: ProyeccionFinal | None = None


class LineaMercado(Salida):
    handicap_local: float | None
    total: float | None
    cuota_local: float | None
    cuota_visita: float | None
    prob_local_sin_margen: float | None


class Bajas(Salida):
    local: int
    visita: int


class PartidoResumen(Salida):
    id: int
    inicio: datetime
    estado: Literal["programado", "en_juego", "final"]
    local: Equipo
    visita: Equipo
    marcador: Marcador | None
    proyeccion: ProyeccionPartido | None
    mercado: LineaMercado | None
    bajas: Bajas


class Jornada(Salida):
    fecha: date
    fechas: list[date]
    partidos: list[PartidoResumen]


class DefensaPosicion(Salida):
    equipo_id: int
    posicion: Posicion | Literal["todas"]
    estadistica: Literal["pts", "reb", "ast", "fg3", "stl", "blk"]
    concede: float
    indice: float
    puesto: int


class PerfilEquipo(Salida):
    equipo_id: int
    victorias: int
    derrotas: int
    ofensiva: float
    defensiva: float
    ritmo: float
    puesto_ofensiva: int
    puesto_defensiva: int
    dias_descanso: int | None
    ultimos: list[Literal["G", "P"]]
    defensa: list[DefensaPosicion]


class Perfiles(Salida):
    local: PerfilEquipo
    visita: PerfilEquipo


class Lesion(Salida):
    jugador: JugadorBreve
    estado: EstadoJugador
    motivo: str | None
    minutos_promedio: float | None
    actualizado: datetime


class Factor(Salida):
    clave: Literal["forma", "minutos", "rival", "ritmo", "bajas", "historial", "contexto"]
    efecto: float
    texto: str


class Proyeccion(Salida):
    partido_id: int
    jugador: JugadorBreve
    rival_id: int
    es_local: bool
    estadistica: Estadistica
    media: float
    minutos: float
    estado_jugador: EstadoJugador
    prob_jugar: float
    pmf: list[float]
    con_mercado: bool = False
    media_modelo: float
    linea_referencia: float
    prob_mas: float
    promedio_temporada: float
    promedio10: float
    factores: list[Factor]

    @model_validator(mode="before")
    @classmethod
    def sin_mercado_el_modelo_es_la_media(cls, datos):
        if isinstance(datos, dict) and "mediaModelo" not in datos and datos.get("media_modelo") is None:
            datos = {**datos, "media_modelo": datos.get("media")}
        return datos


class Pick(Salida):
    id: int
    partido_id: int
    inicio: datetime
    enfrentamiento: str
    jugador: JugadorBreve | None
    equipo_id: int | None
    mercado: Mercado
    lado: Lado
    linea: float | None
    tipo: Literal["valor", "referencia", "arriesgado"]
    prob_modelo: float
    prob_mercado: float | None
    prob_final: float
    cuota: float | None
    casa: str | None
    cuota_justa: float
    cuota_minima: float
    ev: float | None
    fraccion_banca: float | None
    confianza: Literal[1, 2, 3]
    razones: list[str]
    resultado: Resultado
    valor_real: float | None
    clv: float | None


class PartidoDetalle(PartidoResumen):
    equipos: Perfiles
    lesiones: list[Lesion]
    proyecciones: list[Proyeccion]
    picks: list[Pick]


class Bloqueados(Salida):
    valor: int = 0
    referencia: int = 0
    arriesgado: int = 0


class TramoRiesgo(Salida):
    desde: float
    hasta: float | None
    jugadas: int
    salieron: int
    roi: float


class PicksDia(Salida):
    fecha: date
    picks: list[Pick]
    bloqueados: Bloqueados
    tramos: list[TramoRiesgo]


class Parlay(Salida):
    id: int
    perfil: Perfil
    nombre: str
    patas: list[Pick]
    prob_conjunta: float
    prob_independiente: float
    cuota_justa: float
    cuota_minima: float
    cuota: float | None
    ev: float | None
    resultado: Resultado
    cuota_objetivo: float | None
    casa: str | None


class ParlaysDia(Salida):
    fecha: date
    parlays: list[Parlay]
    bloqueados: int


class PromediosJugador(Salida):
    juegos: int
    min: float
    pts: float
    reb: float
    ast: float
    fg3: float
    stl: float
    blk: float
    tov: float
    uso_pct: float
    ts_pct: float


class PartidoJugador(Salida):
    partido_id: int
    fecha: date
    rival_id: int
    es_local: bool
    titular: bool
    min: float
    pts: int
    reb: int
    ast: int
    fg3: int
    stl: int
    blk: int
    tov: int


class ContraRival(Salida):
    equipo_id: int
    juegos: int
    promedios: PromediosJugador


class JugadorDetalle(Salida):
    jugador: JugadorBreve
    equipo: Equipo
    estado: EstadoJugador
    motivo: str | None
    temporada: PromediosJugador
    ultimos10: PromediosJugador
    casa: PromediosJugador
    fuera: PromediosJugador
    partidos: list[PartidoJugador]
    rivales: list[ContraRival]
    proximas: list[Proyeccion]


class TablaDefensa(Salida):
    ventana: Ventana
    equipos: list[Equipo]
    filas: list[DefensaPosicion]


class Lider(Salida):
    jugador: JugadorBreve
    valor: float
    por_minuto36: float
    juegos: int


class Lideres(Salida):
    estadistica: Estadistica
    filas: list[Lider]


class MetricaEstadistica(Salida):
    estadistica: Estadistica
    muestras: int
    mae: float
    mae_temporada: float
    mae_ultimos10: float
    mae_multiplicativo: float
    log_loss: float
    log_loss_base: float
    error_calibracion: float


class PuntoCalibracion(Salida):
    estadistica: Estadistica | Literal["todas"]
    predicha: float
    observada: float
    muestras: int


class MetricaPartido(Salida):
    juegos: int
    mae_margen: float
    mae_total: float
    log_loss_ganador: float
    acierto_ganador: float


class Validacion(Salida):
    version: str
    temporadas: list[str]
    por_estadistica: list[MetricaEstadistica]
    calibracion: list[PuntoCalibracion]
    partido: MetricaPartido | None = None


class RegistroMercado(Salida):
    mercado: Mercado
    liquidados: int
    aciertos: int
    esperada: float


class PuntoSerie(Salida):
    fecha: date
    aciertos: int
    total: int
    unidades: float | None


class Registro(Salida):
    liquidados: int
    aciertos: int
    tasa: float | None
    esperada: float | None
    unidades: float | None
    roi: float | None
    clv_medio: float | None
    por_mercado: list[RegistroMercado]
    serie: list[PuntoSerie]


class MercadoContra(Salida):
    mercado: Mercado
    muestras: int
    log_loss_modelo: float
    log_loss_mercado: float
    log_loss_mezcla: float
    peso: float


class Estrategia(Salida):
    ev_minimo: float
    apuestas: int
    aciertos: int
    unidades: float
    roi: float
    error: float


class ContraMercado(Salida):
    desde: date
    hasta: date
    partidos: int
    mercados: int
    por_mercado: list[MercadoContra]
    estrategia: list[Estrategia]


class Rendimiento(Salida):
    contra_mercado: ContraMercado | None
    validacion: Validacion | None
    registro: Registro


def _exigir_coherencia(jugador_id: int | None, mercado: str, lado: str, linea: float | None) -> None:
    de_equipo = mercado in ("ganador", "handicap", "total")
    lados = ("local", "visita") if mercado in ("ganador", "handicap") else ("mas", "menos")
    if (jugador_id is None) != de_equipo or lado not in lados or (linea is None) != (mercado == "ganador"):
        raise ValueError("pata incoherente")


class Pata(Entrada):
    partido_id: Id
    jugador_id: Id | None
    mercado: Mercado
    lado: Lado
    linea: float | None = Field(ge=-500, le=500)

    @model_validator(mode="after")
    def coherente(self) -> Self:
        _exigir_coherencia(self.jugador_id, self.mercado, self.lado, self.linea)
        return self


class PataCuota(Pata):
    cuota: float = Field(gt=1, le=1_000_000)


class PeticionParlay(Entrada):
    patas: list[Pata] = Field(min_length=1, max_length=12)
    cuota: float | None = Field(gt=1, le=1_000_000)


class ProbPata(Salida):
    prob: float


class EvaluacionParlay(Salida):
    patas: list[ProbPata]
    prob_conjunta: float
    prob_independiente: float
    correlacion: float
    cuota_justa: float
    cuota_minima: float
    ev: float | None
    fraccion_banca: float | None


class PeticionEscenario(Entrada):
    partido_id: Id
    fuera: list[Id] = Field(max_length=15)
    juegan: list[Id] = Field(max_length=15)


class RespuestaEscenario(Salida):
    partido_id: int
    proyeccion: ProyeccionPartido
    proyecciones: list[Proyeccion]


class Casa(Salida):
    id: str
    nombre: str
    tipo: Literal["bolsa", "casa"]
    lineas: int


class PrecioCasa(Salida):
    casa: str
    cuota: float
    apertura: float | None
    disponible: float | None
    actualizada: datetime


class LineaCuota(Salida):
    partido_id: int
    inicio: datetime
    enfrentamiento: str
    jugador: JugadorBreve | None
    equipo_id: int | None
    mercado: Mercado
    lado: Lado
    linea: float | None
    precios: list[PrecioCasa]
    prob_modelo: float
    prob_mercado: float | None
    prob_final: float
    cuota_minima: float
    ev: float
    fraccion_banca: float
    movimiento: float | None


class Cuotas(Salida):
    fecha: date
    actualizada: datetime | None
    casas: list[Casa]
    total: int
    lineas: list[LineaCuota]
    bloqueadas: int


class PeticionLineas(Entrada):
    fecha: date | None
    texto: str = Field(min_length=1, max_length=MAX_CARACTERES)

    @field_validator("texto")
    @classmethod
    def pocos_renglones(cls, texto: str) -> str:
        if len(texto.splitlines()) > MAX_RENGLONES:
            raise ValueError("demasiados renglones")
        return texto


class LineaPropia(Salida):
    texto: str
    partido_id: int
    enfrentamiento: str
    jugador: JugadorBreve | None
    equipo_id: int | None
    mercado: Mercado
    lado: Lado
    linea: float | None
    cuota: float
    prob_modelo: float
    prob_mercado: float | None
    prob_final: float
    cuota_minima: float
    ev: float
    fraccion_banca: float


class Rechazo(Salida):
    texto: str
    motivo: str


class LineasEvaluadas(Salida):
    lineas: list[LineaPropia]
    no_reconocidas: list[Rechazo]


class PeticionSugerencia(Entrada):
    fecha: date | None
    cuota_objetivo: float = Field(ge=1.5, le=50)
    patas_max: int = Field(ge=2, le=8)
    casa: str | None = Field(max_length=40)
    candidatas: list[PataCuota] | None = Field(max_length=120)


class PataSugerida(Salida):
    partido_id: int
    jugador_id: int | None
    mercado: Mercado
    lado: Lado
    linea: float | None
    cuota: float
    jugador: JugadorBreve | None
    equipo_id: int | None
    enfrentamiento: str
    inicio: datetime
    prob: float


class ParlaySugerido(Salida):
    patas: list[PataSugerida]
    cuota: float
    prob_conjunta: float
    prob_independiente: float
    cuota_minima: float
    ev: float
    fraccion_banca: float
    casa: str | None


class Sugerencias(Salida):
    cuota_objetivo: float
    opciones: list[ParlaySugerido]
    mensaje: str | None


# ---------- En vivo ----------

EstadoVivo = Literal["programado", "en_vivo", "descanso", "final"]
LadoCancha = Literal["local", "visita"]


class Puntos(Salida):
    pts: float
    reb: float
    ast: float
    fg3: float


class JugadorVivo(Salida):
    jugador: JugadorBreve
    en_cancha: bool | None
    titular: bool
    min: float
    pts: int
    reb: int
    ast: int
    fg3: int
    stl: int
    blk: int
    tov: int
    faltas: int
    tiros_metidos: int
    tiros_intentados: int
    proyeccion: Puntos | None


class PartidoVivo(Salida):
    partido_id: int
    inicio: datetime
    local: Equipo
    visita: Equipo
    estado: EstadoVivo
    periodo: int
    reloj: str
    marcador: Marcador | None
    posesion: LadoCancha | None
    ultima_jugada: str | None
    prob_local: float | None
    prob_local_inicial: float | None
    atrasado: bool
    destacados: list[JugadorVivo]


class Vivo(Salida):
    fecha: date
    actualizado: datetime | None
    partidos: list[PartidoVivo]


class Periodo(Salida):
    periodo: int
    local: int
    visita: int


class Jugada(Salida):
    orden: int
    periodo: int
    reloj: str
    texto: str
    local: int
    visita: int
    equipo_id: int | None


class PartidoVivoDetalle(PartidoVivo):
    jugadores: list[JugadorVivo]
    por_periodo: list[Periodo]
    jugadas: list[Jugada]


# ---------- Boletas ----------


class PeticionBoleta(Entrada):
    jugadas: list[PataCuota] = Field(min_length=1, max_length=8)
    nombre: str | None = Field(max_length=60)
    cuota: float | None = Field(None, gt=1, le=1_000_000)


class JugadaSeguida(Salida):
    partido_id: int
    enfrentamiento: str
    inicio: datetime
    estado: EstadoVivo
    periodo: int
    reloj: str
    jugador: JugadorBreve | None
    equipo_id: int | None
    mercado: Mercado
    lado: Lado
    linea: float | None
    cuota: float
    actual: float | None
    prob_inicial: float
    prob_ahora: float | None
    resultado: Resultado


class Boleta(Salida):
    id: int
    nombre: str | None
    creada: datetime
    cuota: float
    resultado: Resultado
    prob_inicial: float
    prob_ahora: float | None
    jugadas: list[JugadaSeguida]


class Seguidas(Salida):
    boletas: list[Boleta]
    maximo: int | None


# ---------- Cuentas ----------


class Usuario(Salida):
    id: int
    usuario: str
    nombre: str
    correo: str | None
    rol: Literal["persona", "dueno"]
    plan: Literal["gratis", "pro"]
    pro_hasta: datetime | None
    creado: datetime


class Sesion(Salida):
    token: str
    vence: datetime
    usuario: Usuario


class UsoDiario(Salida):
    funcion: Literal["tu_casa", "sugerir", "escenario", "seguir"]
    usados: int
    limite: int | None


class Cuenta(Salida):
    usuario: Usuario
    uso_hoy: list[UsoDiario]


class ModoRegistro(Salida):
    modo: Literal["cerrado", "invitacion", "abierto"]


class Hecho(Salida):
    ok: bool = True


class Entrar(Entrada):
    usuario: str = Field(min_length=1, max_length=254)
    clave: str = Field(min_length=1, max_length=128)


class Registrar(Entrada):
    usuario: str = Field(pattern=r"^[a-z0-9_.]{3,30}$")
    nombre: str = Field(min_length=1, max_length=60)
    correo: str | None = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    clave: str = Field(min_length=1, max_length=128)
    invitacion: str | None = Field(max_length=40)
    mayor_de_edad: Literal[True]

    @field_validator("usuario", "correo", mode="before")
    @classmethod
    def en_minusculas(cls, valor):
        return (valor.strip().lower() or None) if isinstance(valor, str) else valor

    @field_validator("nombre", mode="before")
    @classmethod
    def sin_espacios(cls, valor):
        return valor.strip() if isinstance(valor, str) else valor


class CambiarClave(Entrada):
    actual: str = Field(min_length=1, max_length=128)
    nueva: str = Field(min_length=1, max_length=128)


class Borrar(Entrada):
    clave: str = Field(min_length=1, max_length=128)


class PersonaAdmin(Usuario):
    suspendida: bool
    ultima_visita: datetime | None


class Personas(Salida):
    total: int
    pro: int
    personas: list[PersonaAdmin]


class DarPro(Entrada):
    usuario_id: Id
    dias: int = Field(ge=1, le=400)
    referencia: str | None = Field(max_length=100)


class Suspender(Entrada):
    usuario_id: Id
    suspendida: bool


class NuevaInvitacion(Entrada):
    usos: int = Field(ge=1, le=500)
    dias_pro: int = Field(ge=0, le=90)
    vence: datetime | None


class Invitacion(Salida):
    codigo: str
    usos: int
    usados: int
    dias_pro: int
    vence: datetime | None
    creada: datetime
