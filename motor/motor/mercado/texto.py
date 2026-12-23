"""Lee el texto pegado de cualquier casa de apuestas, en español o inglés. Ante la duda no adivina.

Función pura: recibe los jugadores y equipos de la fecha. Nunca registra el texto. Las expresiones
regulares son lineales: el texto lo escribe cualquiera.
"""

import re
import unicodedata
from dataclasses import dataclass, field

from motor.mercado.margen import americana_a_decimal
from motor.mercado.nombres import clave_jugador, normalizar

MAX_CARACTERES = 8000
MAX_RENGLONES = 120


@dataclass(frozen=True)
class Fila:
    texto: str
    partido_id: int
    jugador_id: int | None
    equipo_id: int | None
    mercado: str
    lado: str
    linea: float | None
    cuota: float


@dataclass(frozen=True)
class NoReconocida:
    texto: str
    motivo: str


def _palabras(valores: dict[str, str]) -> dict[str, str]:
    return {palabra: valor for valor, lista in valores.items() for palabra in lista.split()}


ESTADISTICAS = _palabras({
    "pts": "puntos punto points point pts ptos", "reb": "rebotes rebote rebounds rebound reb rebs",
    "ast": "asistencias asistencia assists assist ast asist asis", "fg3": "triples triple",
    "stl": "robos robo steals steal stl", "blk": "tapones tapon bloqueos bloqueo blocks block blk",
    "tov": "perdidas perdida perdidos turnovers turnover tov", "pra": "pra", "pr": "pr", "pa": "pa", "ra": "ra",
})  # fmt: skip
DE_PARTIDO = _palabras({
    "ganador": "ganador gana moneyline ml winner win vencedor", "handicap": "handicap spread hcap ventaja",
    "total": "total totales", "periodo": "periodo", "especial": "especial",
})  # fmt: skip
LADOS = _palabras({"mas": "over mas alta altas", "menos": "under menos baja bajas"})
_UNION = {"+", "&", "y", "and", "de", "del"}
_IGNORADAS = set(
    "de del la el los las en a al y and of than the to vs v at por para con sin partido juego game match"
    " jugador jugadores player players props prop cuota cuotas odds apuesta apuestas bet linea line lineas"
    " anotados anotadas made incl incluye incluido prorroga overtime ot tiempo extra hoy manana nba"
    " estadisticas alternativa alternativas especiales crear ver balones se su anotara hara conseguira"
    " obtendra will score record have get equipo team x o u encuentro".split()
)
_VOCABULARIO = _IGNORADAS | set(ESTADISTICAS) | set(DE_PARTIDO) | set(LADOS)
_SIGLAS = set(
    "ATL BOS BKN BRK CHA CHI CLE DAL DEN DET GS GSW HOU IND LAC LAL MEM MIA MIL MIN NO NOP NY NYK OKC ORL"
    " PHI PHX POR SAC SA SAS TOR UTA UTAH WAS WSH".split()
)
_SIGLAS_ALTERNAS = {"GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA", "WSH": "WAS"}
# Otras formas de llamar a un equipo, por la última palabra de su apodo.
_APODOS = {
    "knicks": ("nueva york",), "pelicans": ("nueva orleans",), "76ers": ("filadelfia", "sixers"),
    "warriors": ("golden state",), "thunder": ("oklahoma",), "blazers": ("blazers", "portland"),
    "mavericks": ("mavs",), "timberwolves": ("wolves",), "cavaliers": ("cavs",),
    "clippers": ("los angeles", "la clippers", "los angeles clippers"),
    "lakers": ("los angeles", "la lakers", "los angeles lakers"),
}  # fmt: skip

_FRASES = [
    (re.compile(patron, re.IGNORECASE), cambio)
    for patron, cambio in (
        (r"\b\d{1,2}:\d{2}(?: ?[ap]\.?m\b\.?)?", " "),
        (r"\b\d{1,2}/\d{1,2}(?:/\d{2,4})?\b", " "),
        (r"\b(?:1st|2nd|first|second) (?:half|quarter)\b|\b(?:3rd|4th) quarter\b", " periodo "),
        (r"\b(?:1er|1ro|2do|3er|4to|primer|segundo|tercer|cuarto) (?:cuarto|tiempo)\b", " periodo "),
        (r"\b(?:1a|2a|primera|segunda) mitad\b|\bq[1-4]\b|\b[1-4]q\b|\b[12]h\b", " periodo "),
        (r"\b(?:doble|triple)[ -]doble\b|\b(?:double|triple)[ -]double\b", " especial "),
        (r"\bprimera canasta\b|\bfirst basket\b", " especial "),
        (r"\b(?:tiros|canastas|puntos) de (?:3|tres)(?: puntos)?\b", " triples "),
        (r"\b(?:3|three)[ -]?(?:point(?:er)?s?|pts?|puntos|ptm|pm)\b|\bthrees\b", " triples "),
        (r"\bmoney line\b", " moneyline "),
        (r"\b76ers\b", " sixers "),
    )
]
_COMBO = re.compile(r"\b([pra]) ?\+ ?([pra])(?: ?\+ ?([pra]))?\b", re.IGNORECASE)
_TOKEN = re.compile(r"[+-]?\d+(?:\.\d+)?\+?|[A-Za-z]+|[+&]")


def _preparar(renglon: str) -> list[str]:
    texto = renglon.replace("−", "-").replace("–", "-").replace("—", "-").replace("½", ".5")
    texto = "".join(c for c in unicodedata.normalize("NFKD", texto) if not unicodedata.combining(c))
    texto = " ".join(re.sub(r"(?<=\d),(?=\d)", ".", texto).split())
    for patron, cambio in _FRASES:
        texto = patron.sub(cambio, texto)
    texto = _COMBO.sub(lambda m: "".join(x for x in m.groups() if x).lower(), texto)
    texto = re.sub(r"['’`]", "", texto)
    texto = re.sub(r"(?<=\b[A-Za-z])\.(?=[A-Za-z]{2})", " ", texto)
    texto = re.sub(r"(?<!\d)\.|\.(?!\d)", "", texto)
    texto = re.sub(r"(?<=[A-Za-z])(?=\d)|(?<=\d)(?=[A-Za-z])|(?<=[A-Za-z])-(?=[A-Za-z])", " ", texto)
    return _TOKEN.findall(texto)


def _es_numero(token: str) -> bool:
    return token[-1].isdigit() or (len(token) > 1 and token[-1] == "+")


def _es_desconocida(token: str) -> bool:
    return token.isalpha() and token.lower() not in _VOCABULARIO and token not in _SIGLAS


# ---------- Nombres ----------


@dataclass(frozen=True)
class _Alias:
    es_jugador: bool
    datos: dict
    completo: bool
    sigla: bool = False


def _indice(jugadores: list[dict], equipos: list[dict]) -> dict[tuple, list[_Alias]]:
    indice: dict[tuple, list[_Alias]] = {}

    def agregar(partes: list[str], alias: _Alias) -> None:
        if not partes or (len(partes) == 1 and partes[0] in _VOCABULARIO and not alias.sigla):
            return
        lista = indice.setdefault(tuple(partes), [])
        if all(a.datos["id"] != alias.datos["id"] or a.es_jugador != alias.es_jugador for a in lista):
            lista.append(alias)

    for jugador in jugadores:
        partes = clave_jugador(jugador["nombre"]).split()
        agregar(partes, _Alias(True, jugador, True))
        if len(partes) < 2:
            continue
        agregar([*partes[1:], partes[0]], _Alias(True, jugador, True))
        for apellido in (partes[1:], partes[-1:]):
            agregar(apellido, _Alias(True, jugador, False))
            agregar([partes[0][0], *apellido], _Alias(True, jugador, False))
    for equipo in equipos:
        apodo, ciudad = normalizar(equipo["nombre"]), normalizar(equipo["ciudad"])
        ultima = apodo.split()[-1]
        for nombre in (apodo, ciudad, f"{ciudad} {apodo}", ultima, *_APODOS.get(ultima, ())):
            agregar(nombre.replace("76ers", "sixers").split(), _Alias(False, equipo, True))
        for sigla in (equipo["abrev"], _SIGLAS_ALTERNAS.get(equipo["abrev"], equipo["abrev"])):
            agregar([sigla.lower()], _Alias(False, equipo, True, sigla=True))
    return indice


@dataclass
class _Mencion:
    inicio: int
    fin: int
    candidatos: list[_Alias]


def _menciones(tokens: list[str], indice: dict) -> list[_Mencion]:
    bajos = [t.lower() for t in tokens]
    halladas, i = [], 0
    while i < len(tokens):
        for largo in range(min(5, len(tokens) - i), 0, -1):
            candidatos = indice.get(tuple(bajos[i : i + largo]), [])
            candidatos = [a for a in candidatos if not a.sigla or tokens[i].isupper()]
            # "Seth Curry" no es Stephen Curry: un apellido junto a otro nombre desconocido no vale.
            vecinos = tokens[max(i - 1, 0) : i] + tokens[i + largo : i + largo + 1]
            if any(_es_desconocida(v) and v.lower() not in ("jr", "sr", "ii", "iii", "iv") for v in vecinos):
                candidatos = [a for a in candidatos if a.completo]
            if candidatos:
                halladas.append(_Mencion(i, i + largo, candidatos))
                i += largo - 1
                break
        i += 1
    return halladas


# ---------- Elementos de un renglón ----------


@dataclass(frozen=True)
class _Elemento:
    tipo: str  # mercado, lado, numero
    valor: str
    tras_lado: str = ""  # "lado" o "lado_de" si el número sigue a un más/menos
    ante_estadistica: bool = False
    ante_numero: bool = False


def _mercado_de(grupo: list[str]) -> str:
    estadisticas = {ESTADISTICAS[p] for p in grupo if p in ESTADISTICAS}
    partido = {DE_PARTIDO[p] for p in grupo if p in DE_PARTIDO}
    for especial in ("periodo", "especial", "handicap", "ganador"):
        if especial in partido:
            return especial
    if not estadisticas:
        return "total"
    if len(estadisticas) == 1:
        (unica,) = estadisticas
        return "total_pts" if unica == "pts" and "total" in partido else unica
    combos = {("pts", "reb", "ast"): "pra", ("pts", "reb"): "pr", ("pts", "ast"): "pa", ("reb", "ast"): "ra"}
    return next((m for partes, m in combos.items() if set(partes) == estadisticas), "especial")


def _elementos(tokens: list[str]) -> list[_Elemento]:
    bajos = [t.lower() for t in tokens]
    salida, tras_lado, i = [], "", 0
    while i < len(tokens):
        t = bajos[i]
        siguiente = bajos[i + 1] if i + 1 < len(tokens) else ""
        if t in ESTADISTICAS or t in DE_PARTIDO:
            fin = i + 1
            while fin < len(tokens):
                salto = fin
                while salto < len(tokens) and bajos[salto] in _UNION:
                    salto += 1
                if salto < len(tokens) and (bajos[salto] in ESTADISTICAS or bajos[salto] in DE_PARTIDO):
                    fin = salto + 1
                else:
                    break
            salida.append(_Elemento("mercado", _mercado_de(bajos[i:fin])))
            tras_lado, i = "", fin
            continue
        lado = LADOS.get(t) or ({"o": "mas", "u": "menos"}.get(t) if siguiente[:1].isdigit() else None)
        if lado:
            salida.append(_Elemento("lado", lado))
            tras_lado = "lado"
        elif _es_numero(t):
            salida.append(_Elemento(
                "numero", t, tras_lado, siguiente in ESTADISTICAS, bool(siguiente) and _es_numero(siguiente)
            ))  # fmt: skip
            tras_lado = ""
        else:
            tras_lado = "lado_de" if tras_lado and t in ("de", "than") else ""
        i += 1
    return salida


# ---------- Jugada en construcción ----------


@dataclass
class _Oferta:
    lado: str | None
    linea: float | None
    cuota: float
    con_signo: bool


@dataclass
class _Jugada:
    """Lo que se va juntando de un jugador, equipo o total, quizá a lo largo de varios renglones."""

    clase: str  # jugador, equipo, total, muerta
    datos: dict = field(default_factory=dict)
    textos: list[str] = field(default_factory=list)
    mercado: str | None = None
    cola: list[list] = field(default_factory=list)  # [lado, linea] a la espera de su cuota
    linea: float | None = None
    con_signo: bool = False
    ofertas: list[_Oferta] = field(default_factory=list)
    error: str | None = None

    @property
    def texto(self) -> str:
        return " / ".join(self.textos)[:200]

    def agregar_texto(self, renglon: str) -> None:
        if renglon not in self.textos:
            self.textos.append(renglon)

    def poner_linea(self, valor: float, junto_al_lado: bool, con_signo: bool = False) -> None:
        if junto_al_lado and self.cola and self.cola[-1][1] is None:
            self.cola[-1][1] = valor
        else:
            self.linea, self.con_signo = valor, con_signo

    def poner_cuota(self, cuota: float) -> None:
        lado, linea = self.cola.pop(0) if self.cola else (None, None)
        if linea is None:
            linea = self.linea
        elif self.linea is None:
            self.linea = linea
        self.ofertas.append(_Oferta(lado, linea, cuota, self.con_signo))

    def numero(self, e: _Elemento, mercado: str | None) -> None:
        crudo = e.valor
        if len(crudo) > 9:
            self.error = "No entiendo uno de los números."
            return
        valor = float(crudo.rstrip("+"))
        media = (valor * 2).is_integer()
        dos_decimales = len(crudo.partition(".")[2]) >= 2
        ultima_linea = self.cola[-1][1] if self.cola and self.cola[-1][1] is not None else self.linea
        if crudo.endswith("+"):
            # "25+" es lo mismo que más de 24.5.
            if valor.is_integer() and valor >= 1:
                self.cola.append(["mas", abs(valor) - 0.5])
            else:
                self.error = "No entiendo esa línea con +."
        elif crudo[0] in "+-":
            if abs(valor) >= 100:
                self.poner_cuota(round(americana_a_decimal(valor), 4))
            else:
                self.poner_linea(valor, False, con_signo=True)
        elif media and e.tras_lado == "lado_de":
            self.poner_linea(valor, True)
        elif not media or dos_decimales:
            self._cuota_decimal(valor)
        elif e.tras_lado:
            repite = valor == ultima_linea or e.ante_numero or ultima_linea is None
            self.poner_linea(valor, True) if repite else self._cuota_decimal(valor)
        elif e.ante_estadistica:
            self.poner_linea(valor, False)
        elif valor >= 100:
            if self.clase == "jugador":
                self.error = "No entiendo uno de los números."
            else:
                self.poner_linea(valor, False)
        elif mercado == "ganador" or (self.clase == "equipo" and mercado != "handicap" and not valor.is_integer()):
            self._cuota_decimal(valor)
        elif ultima_linea is None:
            self.poner_linea(valor, False)
        else:
            self._cuota_decimal(valor)

    def _cuota_decimal(self, valor: float) -> None:
        if 1 < valor < 100:
            self.poner_cuota(valor)
        else:
            self.error = "Esa cuota no es válida. Usa decimal (1.87) o americana (-115)."


_MOTIVOS_MERCADO = {
    "periodo": "Solo se evalúan mercados del partido completo, no de cuartos ni mitades.",
    "especial": "Ese mercado no se evalúa.",
}
_ESTADISTICAS_VALIDAS = set(ESTADISTICAS.values())


class _Lector:
    def __init__(self, jugadores: list[dict], equipos: list[dict]) -> None:
        self.indice = _indice(jugadores, equipos)
        self.equipos = equipos
        self.partidos = {e["partido_id"] for e in equipos}
        self.filas: list[Fila] = []
        self.rechazos: list[NoReconocida] = []
        self.jugada: _Jugada | None = None
        self.mercado: str | None = None  # título que vale para lo que sigue
        self.columnas: list[str] = []
        self.partido: int | None = None

    def rechazar(self, texto: str, motivo: str) -> None:
        self.rechazos.append(NoReconocida(texto[:200], motivo))

    # ----- renglón -----

    def leer(self, renglon: str) -> None:
        tokens = _preparar(renglon)
        if not tokens:
            return
        menciones = _menciones(tokens, self.indice)
        jugadores = [m for m in menciones if any(a.es_jugador for a in m.candidatos)]
        if jugadores:
            # El equipo junto a un jugador es adorno.
            self._con_menciones(renglon, tokens, jugadores)
        elif self._es_enfrentamiento(tokens, menciones):
            self._enfrentamiento(renglon, tokens, menciones)
        elif menciones:
            self._con_menciones(renglon, tokens, menciones)
        else:
            self._sin_nombre(renglon, tokens)

    def _con_menciones(self, renglon: str, tokens: list[str], menciones: list[_Mencion]) -> None:
        for n, mencion in enumerate(menciones):
            desde = 0 if n == 0 else mencion.inicio
            hasta = menciones[n + 1].inicio if n + 1 < len(menciones) else len(tokens)
            resto = tokens[desde : mencion.inicio] + tokens[mencion.fin : hasta]
            self._de_alguien(renglon, mencion, _elementos(resto))

    def _de_alguien(self, renglon: str, mencion: _Mencion, elementos: list[_Elemento]) -> None:
        candidatos = self._desempatar(mencion.candidatos, elementos)
        if len(candidatos) > 1:
            nombres = ", ".join(sorted(self._nombre(a) for a in candidatos))
            self._cerrar()
            self.rechazar(renglon, f"Puede ser más de uno: {nombres}. Escribe el nombre completo.")
            self.jugada = _Jugada("muerta")
            return
        alias = candidatos[0]
        pendiente = self.jugada
        adorno = (
            not alias.es_jugador and pendiente and pendiente.clase == "jugador" and not pendiente.ofertas
            and not any(e.tipo == "numero" for e in elementos)
        )  # fmt: skip
        if adorno:
            return
        self._cerrar()
        self.jugada = _Jugada("jugador" if alias.es_jugador else "equipo", alias.datos)
        self._alimentar(renglon, elementos)

    def _desempatar(self, candidatos: list[_Alias], elementos: list[_Elemento]) -> list[_Alias]:
        """Un jugador y una ciudad pueden llamarse igual: el mercado dice cuál es."""
        if len({a.es_jugador for a in candidatos}) < 2:
            return candidatos
        mercado = next((e.valor for e in elementos if e.tipo == "mercado"), self.mercado)
        if mercado is None:
            return candidatos
        de_jugador = mercado in _ESTADISTICAS_VALIDAS
        return [a for a in candidatos if a.es_jugador == de_jugador]

    @staticmethod
    def _nombre(alias: _Alias) -> str:
        datos = alias.datos
        return datos["nombre"] if alias.es_jugador else f"{datos['ciudad']} {datos['nombre']}"

    # ----- enfrentamientos -----

    def _es_enfrentamiento(self, tokens: list[str], menciones: list[_Mencion]) -> bool:
        if len(menciones) != 2 or any(len(m.candidatos) != 1 for m in menciones):
            return False
        a, b = (m.candidatos[0].datos for m in menciones)
        entre = tokens[menciones[0].fin : menciones[1].inicio]
        return a["partido_id"] == b["partido_id"] and a["id"] != b["id"] and not any(map(_es_numero, entre))

    def _enfrentamiento(self, renglon: str, tokens: list[str], menciones: list[_Mencion]) -> None:
        equipos = [m.candidatos[0].datos for m in menciones]
        self.partido = equipos[0]["partido_id"]
        resto = [t for i, t in enumerate(tokens) if not any(m.inicio <= i < m.fin for m in menciones)]
        elementos = _elementos(resto)
        numeros = [e for e in elementos if e.tipo == "numero"]
        mercado = next((e.valor for e in elementos if e.tipo == "mercado"), None)
        pendiente = self.jugada
        if not numeros:
            if not (pendiente and pendiente.clase == "jugador" and not pendiente.ofertas):
                self._cerrar()
                self.mercado, self.columnas = mercado, []
            return
        self._cerrar()
        if (mercado or self.mercado) == "ganador" and len(numeros) == 2:
            for equipo, numero in zip(equipos, numeros, strict=True):
                self.jugada = _Jugada("equipo", equipo, mercado="ganador")
                self._alimentar(renglon, [numero])
                self._cerrar()
            return
        self._sin_nombre(renglon, resto)

    # ----- renglones sin jugador ni equipo -----

    def _sin_nombre(self, renglon: str, tokens: list[str]) -> None:
        elementos = _elementos(tokens)
        if any(map(_es_desconocida, tokens)):
            # Podría ser otro jugador: lo que siga no se le puede atribuir al anterior.
            self._cerrar()
            self.rechazar(renglon, "No reconozco al jugador o equipo en los partidos de esa fecha.")
            self.jugada = _Jugada("muerta")
            return
        mercados = [e.valor for e in elementos if e.tipo == "mercado"]
        numeros = any(e.tipo == "numero" for e in elementos)
        lados = [e.valor for e in elementos if e.tipo == "lado"]
        if not numeros:
            self._titulo(renglon, mercados, lados)
            return
        de_total = any(m in ("total", "total_pts") for m in mercados)
        if de_total and not (self.jugada and self.jugada.clase == "jugador" and not self.jugada.ofertas):
            self._cerrar()
            self.jugada = _Jugada("total")
        elif self.jugada is None:
            if self.mercado not in ("total", "total_pts") and not self._parece_total(elementos):
                self.rechazar(renglon, "No sé a qué jugador o equipo pertenece.")
                return
            self.jugada = _Jugada("total")
        self._alimentar(renglon, elementos)

    @staticmethod
    def _parece_total(elementos: list[_Elemento]) -> bool:
        return any(e.tipo == "lado" for e in elementos) and any(
            e.tipo == "numero" and len(e.valor) <= 6 and e.valor[0].isdigit() and float(e.valor.rstrip("+")) >= 150
            for e in elementos
        )

    def _titulo(self, renglon: str, mercados: list[str], lados: list[str]) -> None:
        pendiente = self.jugada
        esperando = pendiente and pendiente.clase != "muerta" and not pendiente.ofertas
        if mercados:
            if esperando:
                pendiente.mercado = mercados[0]
                pendiente.agregar_texto(renglon)
            else:
                self._cerrar()
                self.mercado, self.columnas = mercados[0], []
        if lados:
            if self.jugada and self.jugada.clase != "muerta":
                self.jugada.cola.extend([lado, None] for lado in lados)
                self.jugada.agregar_texto(renglon)
            else:
                self.columnas = lados

    def _alimentar(self, renglon: str, elementos: list[_Elemento]) -> None:
        jugada = self.jugada
        if jugada is None or jugada.clase == "muerta":
            return
        jugada.agregar_texto(renglon)
        for e in elementos:
            if e.tipo == "lado":
                jugada.cola.append([e.valor, None])
            elif e.tipo == "numero":
                jugada.numero(e, jugada.mercado or self.mercado)
            else:
                if jugada.ofertas and jugada.mercado not in (None, e.valor):
                    # Otro mercado del mismo jugador en el mismo renglón.
                    self._emitir(jugada)
                    jugada.ofertas, jugada.cola, jugada.linea = [], [], None
                jugada.mercado = e.valor

    # ----- cierre -----

    def _cerrar(self) -> None:
        if self.jugada and self.jugada.clase != "muerta":
            self._emitir(self.jugada)
        self.jugada = None

    def _emitir(self, jugada: _Jugada) -> None:
        if jugada.error:
            self.rechazar(jugada.texto, jugada.error)
            return
        if not jugada.ofertas:
            self.rechazar(jugada.texto, "Falta la cuota.")
            return
        if any(linea is not None for _, linea in jugada.cola):
            self.rechazar(jugada.texto, "Falta la cuota de uno de los lados.")
        sueltas = [o for o in jugada.ofertas if o.lado is None]
        if sueltas and len(sueltas) == len(self.columnas):
            for oferta, lado in zip(sueltas, self.columnas, strict=True):
                oferta.lado = lado
        for oferta in jugada.ofertas:
            resultado = getattr(self, f"_fila_{jugada.clase}")(jugada, oferta)
            if isinstance(resultado, str):
                self.rechazar(jugada.texto, resultado)
            else:
                self.filas.append(Fila(jugada.texto, cuota=oferta.cuota, **resultado))

    def _fila_jugador(self, jugada: _Jugada, oferta: _Oferta) -> dict | str:
        mercado = jugada.mercado or self.mercado
        mercado = "pts" if mercado == "total_pts" else mercado
        if mercado in _MOTIVOS_MERCADO:
            return _MOTIVOS_MERCADO[mercado]
        if mercado not in _ESTADISTICAS_VALIDAS:
            return "Falta el mercado (puntos, rebotes, asistencias, triples…)."
        if oferta.linea is None or oferta.linea <= 0 or oferta.con_signo:
            return "Falta la línea."
        if oferta.lado is None:
            return "Falta decir si la cuota es de más o de menos."
        return {
            "partido_id": jugada.datos["partido_id"], "jugador_id": jugada.datos["id"],
            "equipo_id": jugada.datos["equipo_id"], "mercado": mercado, "lado": oferta.lado, "linea": oferta.linea,
        }  # fmt: skip

    def _fila_equipo(self, jugada: _Jugada, oferta: _Oferta) -> dict | str:
        titulo = self.mercado if self.mercado in ("ganador", "handicap", "total", *_MOTIVOS_MERCADO) else None
        mercado = jugada.mercado or titulo
        if mercado in _MOTIVOS_MERCADO:
            return _MOTIVOS_MERCADO[mercado]
        if oferta.lado is not None:
            return "Los totales de un solo equipo no se evalúan."
        if oferta.con_signo:
            mercado = "handicap"
        elif mercado == "handicap" and oferta.linea != 0:
            return "Falta la línea del hándicap con su signo (+ o -)."
        elif mercado in (None, "ganador") and oferta.linea is None:
            mercado = "ganador"
        elif mercado != "handicap":
            return "No sé si es hándicap, ganador o total."
        equipo = jugada.datos
        return {
            "partido_id": equipo["partido_id"], "jugador_id": None, "equipo_id": equipo["id"], "mercado": mercado,
            "lado": "local" if equipo["es_local"] else "visita",
            "linea": None if mercado == "ganador" else oferta.linea,
        }  # fmt: skip

    def _fila_total(self, jugada: _Jugada, oferta: _Oferta) -> dict | str:
        mercado = jugada.mercado or self.mercado
        if mercado in _MOTIVOS_MERCADO:
            return _MOTIVOS_MERCADO[mercado]
        partido = self.partido or (next(iter(self.partidos)) if len(self.partidos) == 1 else None)
        if partido is None:
            return "No sé de qué partido es ese total. Escribe antes los dos equipos."
        if oferta.linea is None or not 100 <= oferta.linea <= 400:
            return "Falta la línea del total."
        if oferta.lado is None:
            return "Falta decir si la cuota es de más o de menos."
        return {
            "partido_id": partido, "jugador_id": None, "equipo_id": None, "mercado": "total",
            "lado": oferta.lado, "linea": oferta.linea,
        }  # fmt: skip


def interpretar(texto: str, jugadores: list[dict], equipos: list[dict]) -> tuple[list[Fila], list[NoReconocida]]:
    """`jugadores`: id, nombre, equipo_id, partido_id. `equipos`: id, abrev, nombre, ciudad, partido_id, es_local."""
    renglones = [r.strip() for r in texto[:MAX_CARACTERES].splitlines() if r.strip()]
    lector = _Lector(jugadores, equipos)
    for renglon in renglones[:MAX_RENGLONES]:
        lector.leer(renglon)
    lector._cerrar()
    return lector.filas, lector.rechazos
