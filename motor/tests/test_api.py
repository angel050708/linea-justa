import sys
from datetime import timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from test_bd_apoyo import HOY, abrir_sesion, base_sembrada, sembrar_precios, url_api, url_cuentas

from motor.api import calculos
from motor.api.app import crear_app
from motor.bd.conexion import conectar

CLAVE = "clave-de-pruebas"
MANANA = str(HOY + timedelta(days=1))


@pytest.fixture(scope="module")
def bd():
    with base_sembrada() as url:
        with conectar(url) as con:
            sembrar_precios(con)
        yield url


@pytest.fixture(scope="module")
def cliente(bd):
    with pytest.MonkeyPatch.context() as parche:
        parche.setenv("DATABASE_URL", url_api(bd))
        parche.setenv("DATABASE_CUENTAS_URL", url_cuentas(bd))
        parche.setenv("CLAVE_INTERNA", CLAVE)
        app = crear_app()
    cabeceras = {"X-Clave-Interna": CLAVE, **abrir_sesion(bd, "angel", rol="dueno")}
    with TestClient(app, headers=cabeceras, raise_server_exceptions=False) as cliente:
        yield cliente


def pedir(cliente, ruta, estado=200, **opciones):
    respuesta = cliente.request("POST" if "json" in opciones or "content" in opciones else "GET", ruta, **opciones)
    assert respuesta.status_code == estado, respuesta.text
    cuerpo = respuesta.json()
    if estado >= 400:
        assert set(cuerpo) == {"error"} and set(cuerpo["error"]) == {"codigo", "mensaje"}
    return cuerpo


def claves(objeto: dict, esperadas: str):
    assert set(objeto) == set(esperadas.split())


RESUMEN = "id inicio estado local visita marcador proyeccion mercado bajas"
PICK = (
    "id partidoId inicio enfrentamiento jugador equipoId mercado lado linea tipo probModelo probMercado"
    " probFinal cuota casa cuotaJusta cuotaMinima ev fraccionBanca confianza razones resultado"
    " valorReal clv"
)
PROYECCION = (
    "partidoId jugador rivalId esLocal estadistica media minutos estadoJugador probJugar pmf"
    " lineaReferencia probMas promedioTemporada promedio10 factores conMercado mediaModelo"
)
PROMEDIOS = "juegos min pts reb ast fg3 stl blk tov usoPct tsPct"


def test_sin_clave_no_arranca(monkeypatch):
    monkeypatch.delenv("CLAVE_INTERNA", raising=False)
    with pytest.raises(RuntimeError):
        crear_app()


@pytest.mark.parametrize("clave", [None, "", "otra", "clave-de-pruebas-x", "clavé"])
def test_clave_ausente_o_mala(cliente, clave):
    cabecera = {} if clave is None else {"X-Clave-Interna": clave.encode("latin-1")}
    del cliente.headers["X-Clave-Interna"]
    try:
        for ruta in ("/v1/estado", "/v1/no-existe", "/docs"):
            pedir(cliente, ruta, 401, headers=cabecera)
        assert cliente.get("/salud").json() == {"ok": True}
    finally:
        cliente.headers["X-Clave-Interna"] = CLAVE


def test_no_hay_documentacion(cliente):
    for ruta in ("/docs", "/redoc", "/openapi.json"):
        pedir(cliente, ruta, 404)


def test_estado(cliente):
    estado = pedir(cliente, "/v1/estado")
    claves(
        estado,
        "ultimaCorrida proximaCorrida versionModelo entrenadoEn datosHasta propsConCuotas fuentes cuotasActualizadas",
    )
    claves(estado["ultimaCorrida"], "inicio fin estado")
    assert estado["versionModelo"] == "v1" and estado["propsConCuotas"] is True and estado["cuotasActualizadas"]
    assert estado["fuentes"] == [{"nombre": "jugadores", "actualizada": "2026-12-22T12:30:00Z"}]


def test_jornada(cliente):
    jornada = pedir(cliente, "/v1/jornada")
    claves(jornada, "fecha fechas partidos")
    assert jornada["fecha"] == MANANA and len(jornada["fechas"]) == 2
    (partido,) = jornada["partidos"]
    claves(partido, RESUMEN)
    claves(partido["local"], "id abrev nombre ciudad color colorAlt")
    claves(partido["proyeccion"], "puntosLocal puntosVisita margen total sigmaMargen sigmaTotal probLocal ritmo final")
    assert partido["proyeccion"]["final"] is None
    assert partido["mercado"]["handicapLocal"] == -6.5 and partido["mercado"]["total"] == 224.5
    assert 0.68 < partido["mercado"]["probLocalSinMargen"] < 0.72
    assert partido["bajas"] == {"local": 1, "visita": 0} and partido["marcador"] is None

    jugado = pedir(cliente, f"/v1/jornada?fecha={HOY - timedelta(days=2)}")["partidos"][0]
    assert jugado["marcador"] == {"local": 110, "visita": 101} and jugado["mercado"] is None
    assert pedir(cliente, "/v1/jornada?fecha=2001-01-01")["partidos"] == []
    pedir(cliente, "/v1/jornada?fecha=ayer", 422)


def test_partido(cliente):
    partido = pedir(cliente, "/v1/partidos/100")
    claves(partido, RESUMEN + " equipos lesiones proyecciones picks")
    claves(
        partido["equipos"]["local"],
        "equipoId victorias derrotas ofensiva defensiva ritmo puestoOfensiva puestoDefensiva diasDescanso ultimos defensa",
    )
    claves(partido["equipos"]["local"]["defensa"][0], "equipoId posicion estadistica concede indice puesto")
    assert partido["equipos"]["visita"]["victorias"] == 0
    claves(partido["lesiones"][0], "jugador estado motivo minutosPromedio actualizado")
    claves(partido["proyecciones"][0], PROYECCION)
    claves(partido["proyecciones"][0]["jugador"], "id nombre posicion equipoId dorsal")
    assert [p["linea"] for p in partido["picks"]] == [26.5]
    pedir(cliente, "/v1/partidos/12345", 404)
    pedir(cliente, "/v1/partidos/abc", 422)
    pedir(cliente, f"/v1/partidos/{10**30}", 422)


def test_picks_y_parlays_solo_vigentes(cliente):
    dia = pedir(cliente, "/v1/picks")
    claves(dia, "fecha picks bloqueados tramos")
    assert dia["bloqueados"] == {"valor": 0, "referencia": 0, "arriesgado": 0} and dia["tramos"] == []
    (pick,) = dia["picks"]
    claves(pick, PICK)
    assert pick["enfrentamiento"] == "LAC @ BOS" and pick["jugador"]["id"] == 10

    parlays = pedir(cliente, f"/v1/parlays?fecha={MANANA}")
    (parlay,) = parlays["parlays"]
    claves(
        parlay,
        "id perfil nombre patas probConjunta probIndependiente cuotaJusta cuotaMinima cuota ev resultado cuotaObjetivo casa",
    )
    assert parlay["nombre"] == "Seguro"
    claves(parlay["patas"][0], PICK)


def test_jugadores(cliente):
    assert [j["id"] for j in pedir(cliente, "/v1/jugadores?buscar=JÁY")] == [11, 10]
    assert [j["dorsal"] for j in pedir(cliente, "/v1/jugadores?buscar=derrick")] == ["00"]
    assert pedir(cliente, "/v1/jugadores?buscar=%25%25") == []
    pedir(cliente, "/v1/jugadores?buscar=a", 422)
    pedir(cliente, "/v1/jugadores?buscar=" + "a" * 41, 422)
    pedir(cliente, "/v1/jugadores", 422)


def test_ficha_de_jugador(cliente):
    ficha = pedir(cliente, "/v1/jugadores/10")
    claves(ficha, "jugador equipo estado motivo temporada ultimos10 casa fuera partidos rivales proximas")
    claves(ficha["temporada"], PROMEDIOS)
    assert ficha["temporada"]["pts"] == 25 and ficha["casa"]["pts"] == 30 and ficha["fuera"]["juegos"] == 1
    assert ficha["temporada"]["tsPct"] == pytest.approx(50 / (2 * 2 * 22.2))
    claves(ficha["partidos"][0], "partidoId fecha rivalId esLocal titular min pts reb ast fg3 stl blk tov")
    claves(ficha["rivales"][0], "equipoId juegos promedios")
    claves(ficha["proximas"][0], PROYECCION)
    sin_historia = pedir(cliente, "/v1/jugadores/21")
    assert ficha["jugador"]["dorsal"] == "0" and sin_historia["jugador"]["dorsal"] is None
    assert sin_historia["temporada"]["juegos"] == 0 and sin_historia["estado"] == "disponible"
    pedir(cliente, "/v1/jugadores/999", 404)


def test_defensa_y_lideres(cliente):
    tabla = pedir(cliente, "/v1/defensa")
    claves(tabla, "ventana equipos filas")
    assert tabla["ventana"] == "temporada" and len(tabla["filas"]) == 1
    assert pedir(cliente, "/v1/defensa?ventana=15")["filas"] == []
    pedir(cliente, "/v1/defensa?ventana=7", 422)

    lideres = pedir(cliente, "/v1/lideres?estadistica=pra")
    claves(lideres, "estadistica filas")
    (fila,) = lideres["filas"]
    claves(fila, "jugador valor porMinuto36 juegos")
    assert fila["valor"] == 37 and fila["porMinuto36"] == 37 and fila["juegos"] == 2
    pedir(cliente, "/v1/lideres?estadistica=fga", 422)


def test_rendimiento_cuenta_todo_lo_liquidado(cliente):
    datos = pedir(cliente, "/v1/rendimiento")
    assert datos["contraMercado"] is None
    claves(datos["validacion"], "version temporadas porEstadistica calibracion partido")
    assert datos["validacion"]["porEstadistica"][0]["maeUltimos10"] == 4.8
    registro = datos["registro"]
    claves(registro, "liquidados aciertos tasa esperada unidades roi clvMedio porMercado serie")
    assert (registro["liquidados"], registro["aciertos"], registro["tasa"]) == (2, 1, 0.5)
    assert registro["esperada"] == pytest.approx(0.6)
    assert registro["unidades"] == registro["roi"] == pytest.approx(1.1)
    claves(registro["porMercado"][0], "mercado liquidados aciertos esperada")
    claves(registro["serie"][0], "fecha aciertos total unidades")


PATA = {"partidoId": 100, "jugadorId": 10, "mercado": "pts", "lado": "mas", "linea": 26.5}


def motor_falso(monkeypatch, modulo, **funciones):
    monkeypatch.setitem(sys.modules, f"motor.modelos.{modulo}", SimpleNamespace(**funciones))


def test_evaluar_parlay(cliente, monkeypatch):
    def evaluar(con, patas):
        assert patas[0]["jugador_id"] == 10
        return {"patas": [{"prob": 0.6}], "probConjunta": 0.6, "probIndependiente": 0.6, "correlacion": 0}

    motor_falso(monkeypatch, "parlay", evaluar=evaluar)
    r = pedir(cliente, "/v1/parlay/evaluar", json={"patas": [PATA], "cuota": 2.0})
    claves(r, "patas probConjunta probIndependiente correlacion cuotaJusta cuotaMinima ev fraccionBanca")
    assert r["cuotaMinima"] == pytest.approx(1.05 / 0.6)
    assert r["ev"] == pytest.approx(0.2) and r["fraccionBanca"] == 0.02
    sin_cuota = pedir(cliente, "/v1/parlay/evaluar", json={"patas": [PATA], "cuota": None})
    assert sin_cuota["ev"] is None and sin_cuota["fraccionBanca"] is None


@pytest.mark.parametrize(
    "cuerpo",
    [
        {"patas": [], "cuota": None},
        {"patas": [PATA] * 13, "cuota": None},
        {"patas": [PATA], "cuota": 1},
        {"patas": [PATA], "cuota": None, "extra": 1},
        {"patas": [{**PATA, "extra": 1}], "cuota": None},
        {"patas": [{**PATA, "jugadorId": None}], "cuota": None},
        {"patas": [{**PATA, "lado": "local"}], "cuota": None},
        {"patas": [{**PATA, "linea": None}], "cuota": None},
        {"patas": [{**PATA, "mercado": "goles"}], "cuota": None},
    ],
)
def test_parlay_invalido(cliente, cuerpo):
    pedir(cliente, "/v1/parlay/evaluar", 422, json=cuerpo)


def test_json_roto(cliente):
    pedir(cliente, "/v1/parlay/evaluar", 400, content=b"{", headers={"Content-Type": "application/json"})


@pytest.mark.parametrize(("error", "estado"), [(LookupError, 404), (ValueError, 422), (RuntimeError, 500)])
def test_errores_del_motor_no_se_filtran(cliente, monkeypatch, error, estado):
    def evaluar(con, patas):
        raise error("select secreto from tabla")

    motor_falso(monkeypatch, "parlay", evaluar=evaluar)
    r = pedir(cliente, "/v1/parlay/evaluar", estado, json={"patas": [PATA], "cuota": None})
    assert "secreto" not in str(r)


def test_escenario(cliente, monkeypatch):
    partido = pedir(cliente, "/v1/partidos/100")

    def recalcular(con, partido_id, fuera, juegan):
        assert (partido_id, fuera, juegan) == (100, [10], [])
        sin_dorsal = [{**p, "jugador": {**p["jugador"], "dorsal": None}} for p in partido["proyecciones"]]
        return {"partidoId": 100, "proyeccion": partido["proyeccion"], "proyecciones": sin_dorsal}

    motor_falso(monkeypatch, "escenario", recalcular=recalcular)
    cuerpo = {"partidoId": 100, "fuera": [10], "juegan": []}
    r = pedir(cliente, "/v1/escenario", json=cuerpo)
    claves(r, "partidoId proyeccion proyecciones")
    claves(r["proyecciones"][0], PROYECCION)
    assert [p["jugador"] for p in r["proyecciones"]] == [p["jugador"] for p in partido["proyecciones"]]

    pedir(cliente, "/v1/escenario", 404, json={**cuerpo, "partidoId": 5})
    pedir(cliente, "/v1/escenario", 422, json={**cuerpo, "fuera": list(range(1, 17))})
    with calculos._turno_escenario:
        pedir(cliente, "/v1/escenario", 503, json=cuerpo)
    pedir(cliente, "/v1/escenario", json=cuerpo)
