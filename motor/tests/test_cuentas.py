"""Quién puede hacer qué: sin sesión, gratis, Pro, dueño y cuenta suspendida."""

import math
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.types.json import Jsonb
from test_bd_apoyo import AHORA, HOY, abrir_sesion, base_sembrada, insertar, sembrar_precios, url_api, url_cuentas

from motor.api.app import crear_app
from motor.bd.conexion import conectar
from motor.bd.migrar import crear_dueno
from motor.cuentas import claves
from motor.picks.boletas import anular_abandonadas, liquidar_boletas

CLAVE = "clave-de-pruebas"
BUENA = "Balon-Naranja-77"
MANANA = str(HOY + timedelta(days=1))
PTS = {"partidoId": 100, "jugadorId": 10, "mercado": "pts", "lado": "mas", "linea": 26.5, "cuota": 2.0}
GANADOR = {"partidoId": 100, "jugadorId": None, "mercado": "ganador", "lado": "local", "linea": None, "cuota": 1.4}
PUBLICAS = {"/v1/cuentas/registro", "/v1/cuentas/entrar", "/v1/cuentas/registrar", "/salud"}


@pytest.fixture
def bd():
    with base_sembrada() as url:
        with conectar(url) as con:
            sembrar_precios(con)
            corrida = con.execute("select id from corridas").fetchone()["id"]
            for desde, tipo, cuantos in ((5.5, "valor", 3), (10.5, "referencia", 4), (15.5, "arriesgado", 2)):
                for i in range(cuantos):
                    precio = {} if tipo == "referencia" else {"cuota": 2.0, "casa": "a", "ev": 0.01 * (i + 1), "fraccion_banca": 0.01}
                    insertar(con, "picks", corrida_id=corrida, fecha=HOY + timedelta(days=1), partido_id=100, jugador_id=20,
                             equipo_id=2, mercado="reb", lado="menos", linea=desde + i, tipo=tipo, prob_modelo=0.6, prob_final=0.6,
                             cuota_justa=1.67, cuota_minima=1.72, confianza=2, razones=["Forma"], **precio)
            for objetivo in (2, 3, 5):
                insertar(con, "parlays", corrida_id=corrida, fecha=HOY + timedelta(days=1), perfil="por_cuota",
                         nombre=str(objetivo), prob_conjunta=0.4, prob_independiente=0.4, cuota_justa=2.5, cuota_minima=2.6,
                         cuota_objetivo=objetivo)
            for i in range(12):
                insertar(con, "lineas_mercado", partido_id=100, jugador_id=10, equipo_id=1, fecha=HOY + timedelta(days=1),
                         mercado="ast", lado="mas", linea=i + 0.5, prob_modelo=0.5, prob_mercado=0.5, prob_final=0.4 + i / 100,
                         mejor_cuota=2.0, mejor_casa="kalshi", cuota_minima=2.1, ev=0.05, fraccion_banca=0.01, movimiento=0.02)
        yield url


@pytest.fixture
def app(bd, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", url_api(bd))
    monkeypatch.setenv("DATABASE_CUENTAS_URL", url_cuentas(bd))
    monkeypatch.setenv("CLAVE_INTERNA", CLAVE)
    monkeypatch.setenv("REGISTRO", "invitacion")
    # Las correlaciones viven en un archivo del modelo entrenado, que aquí no existe.
    monkeypatch.setattr("motor.modelos.parlay.correlaciones", lambda con: {})
    monkeypatch.setattr("motor.modelos.correlacion.conjunta", lambda _, patas: math.prod(p["prob"] for p in patas))
    return crear_app()


@pytest.fixture
def api(app):
    with TestClient(app, headers={"X-Clave-Interna": CLAVE, "X-Ip": "203.0.113.7"}, raise_server_exceptions=False) as cliente:
        yield cliente


@pytest.fixture
def gratis(bd):
    return abrir_sesion(bd, "gratis")


@pytest.fixture
def pro(bd):
    return abrir_sesion(bd, "pro", dias_pro=30)


@pytest.fixture
def dueno(bd):
    return abrir_sesion(bd, "angel", rol="dueno")


def rutas(app) -> list[tuple[str, str]]:
    return [(ruta, metodo.upper()) for ruta, metodos in app.openapi()["paths"].items() for metodo in metodos]


def codigo(respuesta) -> str:
    return respuesta.json()["error"]["codigo"]


def id_de(bd, usuario: str) -> int:
    with conectar(bd) as con:
        return con.execute("select id from usuarios where usuario = %s", (usuario,)).fetchone()["id"]


def invitar(api, dueno, usos=1, dias_pro=0) -> str:
    r = api.post("/v1/admin/invitaciones", headers=dueno, json={"usos": usos, "diasPro": dias_pro, "vence": None})
    assert r.status_code == 200, r.text
    return r.json()["codigo"]


def registro(invitacion, usuario="nueva", **cambios) -> dict:
    return {"usuario": usuario, "nombre": "Nueva", "correo": None, "clave": BUENA, "invitacion": invitacion, "mayorDeEdad": True, **cambios}


# ---------- Quién entra a dónde


def test_toda_ruta_exige_sesion_menos_las_publicas(app, api):
    todas = rutas(app)
    assert len(todas) > 25 and PUBLICAS <= {ruta for ruta, _ in todas}
    for ruta, metodo in todas:
        if ruta in PUBLICAS:
            continue
        direccion = ruta.replace("{partido_id}", "100").replace("{jugador_id}", "10").replace("{boleta_id}", "1")
        for cabecera in ({}, {"X-Sesion": "x" * 43}, {"X-Sesion": "corta"}):
            r = api.request(metodo, direccion, headers=cabecera, json={} if metodo == "POST" else None)
            assert (r.status_code, codigo(r)) == (401, "sin_sesion"), f"{metodo} {ruta}"


def test_ni_las_publicas_sin_la_clave_interna(app):
    with TestClient(app, raise_server_exceptions=False) as cliente:
        assert cliente.get("/v1/cuentas/registro").status_code == 401
        assert cliente.post("/v1/cuentas/entrar", json={"usuario": "a", "clave": "b"}).status_code == 401


def test_administracion_solo_del_dueno(app, api, gratis, pro, dueno):
    administrativas = [(ruta, metodo) for ruta, metodo in rutas(app) if "/admin" in ruta]
    assert len(administrativas) == 5
    for ruta, metodo in administrativas:
        for quien in (gratis, pro):
            r = api.request(metodo, ruta, headers=quien, json={} if metodo == "POST" else None)
            assert r.status_code == 403, f"{metodo} {ruta}"
    assert api.get("/v1/admin/personas", headers=dueno).status_code == 200


# ---------- Entrar y registrarse


def test_entrar_no_dice_si_la_cuenta_existe(api, bd):
    abrir_sesion(bd, "ana", clave_hash=claves.cifrar(BUENA))
    abrir_sesion(bd, "mala", clave_hash=claves.cifrar(BUENA))
    with conectar(bd) as con:
        con.execute("update usuarios set suspendida = true where usuario = 'mala'")
    malas = (("ana", "otra"), ("nadie", BUENA), ("mala", BUENA))
    respuestas = [api.post("/v1/cuentas/entrar", json={"usuario": u, "clave": c}) for u, c in malas]
    assert {(r.status_code, r.text) for r in respuestas} == {(401, respuestas[0].text)}
    r = api.post("/v1/cuentas/entrar", json={"usuario": " ANA ", "clave": BUENA})
    assert r.status_code == 200 and "hash" not in r.text.lower()
    assert api.get("/v1/cuentas/yo", headers={"X-Sesion": r.json()["token"]}).json()["usuario"]["usuario"] == "ana"


def test_muchos_intentos_frenan_la_cuenta_y_no_a_los_demas(api, bd):
    for usuario in ("ana", "beto"):
        abrir_sesion(bd, usuario, clave_hash=claves.cifrar(BUENA))

    def intento(usuario, clave, ip):
        return api.post("/v1/cuentas/entrar", json={"usuario": usuario, "clave": clave}, headers={"X-Ip": ip})

    for _ in range(10):
        assert intento("ana", "mala", "10.0.0.1").status_code == 401
    assert codigo(intento("ana", BUENA, "10.0.0.1")) == "demasiados_intentos"
    assert intento("beto", BUENA, "10.0.0.1").status_code == 200
    # Quien manda claves malas no le cierra la puerta a la dueña de la cuenta, que entra desde otro lado.
    assert intento("ana", BUENA, "10.0.1.1").status_code == 200


def test_registro_por_invitacion(api, bd, dueno):
    entrar = lambda datos: api.post("/v1/cuentas/registrar", json=datos)  # noqa: E731
    assert codigo(entrar(registro(None))) == "invitacion_invalida"
    assert codigo(entrar(registro("inventada"))) == "invitacion_invalida"
    invitacion = invitar(api, dueno, dias_pro=7)
    assert codigo(entrar(registro(invitacion, clave="corta"))) == "clave_debil"
    assert codigo(entrar(registro(invitacion, clave="nueva123456"))) == "clave_debil"
    assert entrar(registro(invitacion, mayorDeEdad=False)).status_code in (400, 422)
    assert codigo(entrar(registro(invitacion, usuario="angel"))) == "usuario_ocupado"  # no gasta la invitación
    r = entrar(registro(invitacion))
    assert r.status_code == 200, r.text
    assert r.json()["usuario"]["plan"] == "pro" and r.json()["usuario"]["rol"] == "persona"
    assert codigo(entrar(registro(invitacion, usuario="otra"))) == "invitacion_invalida"


def test_una_invitacion_no_se_gasta_dos_veces_a_la_vez(api, dueno):
    invitacion = invitar(api, dueno)
    with ThreadPoolExecutor(4) as hilos:
        pedidos = [registro(invitacion, usuario=f"persona{i}") for i in range(4)]
        estados = list(hilos.map(lambda datos: api.post("/v1/cuentas/registrar", json=datos).status_code, pedidos))
    assert estados.count(200) == 1


def test_no_se_puede_pedir_rol_ni_plan(api, dueno):
    r = api.post("/v1/cuentas/registrar", json={**registro(invitar(api, dueno)), "rol": "dueno", "plan": "pro"})
    assert r.status_code in (400, 422)


def test_registro_cerrado(app, api, dueno):
    app.state.registro = "cerrado"
    assert codigo(api.post("/v1/cuentas/registrar", json=registro(invitar(api, dueno)))) == "registro_cerrado"


# ---------- Sesiones


def test_salir_cambiar_clave_y_borrar(api, bd):
    primera = abrir_sesion(bd, "ana", clave_hash=claves.cifrar(BUENA))
    segunda = abrir_sesion(bd, "ana")
    yo = lambda sesion: api.get("/v1/cuentas/yo", headers=sesion).status_code  # noqa: E731
    cambio = {"actual": "otra", "nueva": "Canasta-Larga-88"}
    assert codigo(api.post("/v1/cuentas/clave", headers=primera, json=cambio)) == "clave_incorrecta"
    nueva = api.post("/v1/cuentas/clave", headers=primera, json={**cambio, "actual": BUENA})
    assert nueva.status_code == 200, nueva.text
    # Ni la sesión desde la que se cambió sigue viva: su token pudo ser copiado.
    assert (yo(primera), yo(segunda)) == (401, 401)
    primera = {"X-Sesion": nueva.json()["token"]}
    assert yo(primera) == 200
    tercera = abrir_sesion(bd, "ana")
    assert api.post("/v1/cuentas/salir", headers=tercera).status_code == 200
    assert (yo(primera), yo(tercera)) == (200, 401)
    assert codigo(api.post("/v1/cuentas/borrar", headers=primera, json={"clave": "otra"})) == "clave_incorrecta"
    assert api.post("/v1/cuentas/borrar", headers=primera, json={"clave": cambio["nueva"]}).status_code == 200
    assert yo(primera) == 401


def test_la_sesion_vence_y_la_base_no_guarda_el_token(api, bd, gratis):
    with conectar(bd) as con:
        assert con.execute("select 1 from sesiones where token_hash = %s", (gratis["X-Sesion"].encode(),)).fetchone() is None
        con.execute("update sesiones set vence = now() - interval '1 second'")
    assert api.get("/v1/cuentas/yo", headers=gratis).status_code == 401


def test_suspender_saca_a_la_persona(api, bd, gratis, dueno):
    peticion = {"usuarioId": id_de(bd, "gratis"), "suspendida": True}
    assert api.post("/v1/admin/suspender", headers=dueno, json=peticion).json()["suspendida"] is True
    assert api.get("/v1/picks", headers=gratis).status_code == 401
    assert codigo(api.post("/v1/admin/suspender", headers=dueno, json={**peticion, "usuarioId": id_de(bd, "angel")})) == "es_el_dueno"
    assert codigo(api.post("/v1/cuentas/borrar", headers=dueno, json={"clave": "x"})) == "es_el_dueno"


# ---------- Gratis y Pro


def test_dar_pro_se_suma_y_se_vence(api, bd, gratis, dueno):
    plan = lambda: api.get("/v1/cuentas/yo", headers=gratis).json()["usuario"]["plan"]  # noqa: E731
    assert plan() == "gratis"
    peticion = {"usuarioId": id_de(bd, "gratis"), "dias": 30, "referencia": "transferencia 1"}
    primera = api.post("/v1/admin/pro", headers=dueno, json=peticion).json()["proHasta"]
    assert api.post("/v1/admin/pro", headers=dueno, json=peticion).json()["proHasta"] > primera
    assert plan() == "pro"
    with conectar(bd) as con:
        con.execute("update suscripciones set desde = now() - interval '9 days', hasta = now() - interval '1 day'")
    assert plan() == "gratis"


def test_picks_y_parlays_por_plan(api, gratis, pro):
    pedir = lambda ruta, quien: api.get(f"{ruta}?fecha={MANANA}", headers=quien).json()  # noqa: E731
    todo, poco = pedir("/v1/picks", pro), pedir("/v1/picks", gratis)
    assert len(todo["picks"]) == 10 and set(todo["bloqueados"].values()) == {0}
    assert sorted(p["tipo"] for p in poco["picks"]) == ["arriesgado", "referencia", "referencia", "valor"]
    assert poco["bloqueados"] == {"valor": 3, "referencia": 2, "arriesgado": 1}
    # La página del partido no destapa lo que la lista esconde.
    ids = {p["id"] for p in poco["picks"]}
    assert {p["id"] for p in api.get("/v1/partidos/100", headers=gratis).json()["picks"]} == ids
    assert len(api.get("/v1/partidos/100", headers=pro).json()["picks"]) == 10
    parlays = pedir("/v1/parlays", gratis)
    assert [p["cuotaObjetivo"] for p in parlays["parlays"]] == [2] and parlays["bloqueados"] == 3
    assert len(pedir("/v1/parlays", pro)["parlays"]) == 4


def test_lo_liquidado_es_de_todos(api, bd, gratis):
    with conectar(bd) as con:
        con.execute("update picks set resultado = 'pierde' where fecha = %s", (HOY + timedelta(days=1),))
        con.execute("update parlays set resultado = 'pierde'")
    dia = api.get(f"/v1/picks?fecha={MANANA}", headers=gratis).json()
    assert len(dia["picks"]) == 10 and set(dia["bloqueados"].values()) == {0}
    assert len(api.get(f"/v1/parlays?fecha={MANANA}", headers=gratis).json()["parlays"]) == 4


def test_cuotas_gratis_no_se_sacan_con_filtros(api, gratis, pro):
    vistas = set()
    filtros = "orden=cuota orden=probabilidad mercado=ast partidoId=100 jugadorId=10 casa=kalshi cuotaMin=1.9 desde=5 limite=200"
    for filtro in ("", *filtros.split(), f"fecha={MANANA}"):
        respuesta = api.get(f"/v1/cuotas?{filtro}", headers=gratis)
        assert respuesta.status_code == 200, f"{filtro}: {respuesta.text}"
        r = respuesta.json()
        vistas |= {(x["mercado"], x["lado"], x["linea"]) for x in r["lineas"]}
        assert all(x["movimiento"] is None for x in r["lineas"])
    assert len(vistas) == 5
    todas = api.get("/v1/cuotas", headers=pro).json()
    assert todas["total"] == 15 and todas["bloqueadas"] == 0 and todas["lineas"][0]["movimiento"] is not None
    assert api.get("/v1/cuotas", headers=gratis).json()["bloqueadas"] == 10


def test_usos_diarios(api, bd, gratis, pro):
    pegado = {"fecha": MANANA, "texto": "Jayson Tatum mas de 26.5 puntos 2.00"}
    revisar = lambda quien: api.post("/v1/lineas/evaluar", headers=quien, json=pegado)  # noqa: E731
    with ThreadPoolExecutor(6) as hilos:
        estados = list(hilos.map(lambda _: revisar(gratis).status_code, range(6)))
    assert sorted(estados) == [200, 200, 200, 429, 429, 429]
    assert codigo(revisar(gratis)) == "limite_diario"
    uso = {u["funcion"]: (u["usados"], u["limite"]) for u in api.get("/v1/cuentas/yo", headers=gratis).json()["usoHoy"]}
    assert uso == {"tu_casa": (3, 3), "sugerir": (0, 2), "escenario": (0, 1), "seguir": (0, 10)}
    assert {revisar(pro).status_code for _ in range(5)} == {200}


def test_un_pedido_fallido_no_gasta_uso(api, gratis):
    mala = {"partidoId": 12345, "fuera": [], "juegan": []}
    assert api.post("/v1/escenario", headers=gratis, json=mala).status_code >= 400
    uso = {u["funcion"]: u["usados"] for u in api.get("/v1/cuentas/yo", headers=gratis).json()["usoHoy"]}
    assert uso["escenario"] == 0


# ---------- Boletas


def seguir(api, quien, *jugadas, nombre=None):
    return api.post("/v1/seguidas", headers=quien, json={"jugadas": list(jugadas), "nombre": nombre})


def test_boletas_propias_y_ajenas(api, gratis, pro):
    r = seguir(api, gratis, PTS, GANADOR, nombre="La buena")
    assert r.status_code == 200, r.text
    mia = r.json()
    assert mia["cuota"] == pytest.approx(2.8) and mia["resultado"] == "pendiente" and len(mia["jugadas"]) == 2
    assert api.get("/v1/seguidas", headers=pro).json()["boletas"] == []
    assert api.delete(f"/v1/seguidas/{mia['id']}", headers=pro).status_code == 404
    lista = api.get("/v1/seguidas", headers=gratis).json()
    assert [b["id"] for b in lista["boletas"]] == [mia["id"]] and lista["maximo"] == 3
    assert api.delete(f"/v1/seguidas/{mia['id']}", headers=gratis).status_code == 200
    assert api.get("/v1/seguidas", headers=gratis).json()["boletas"] == []


def test_tope_de_boletas_y_prob_en_vivo(api, bd, gratis, pro):
    with ThreadPoolExecutor(5) as hilos:
        estados = list(hilos.map(lambda _: seguir(api, gratis, PTS).status_code, range(5)))
    assert sorted(estados) == [200, 200, 200, 402, 402]
    assert codigo(seguir(api, gratis, PTS)) == "requiere_pro"
    for _ in range(4):
        assert seguir(api, pro, PTS).status_code == 200
    with conectar(bd) as con:
        con.execute("update partidos set inicio = now() - interval '1 hour' where id = 100")
        insertar(con, "vivo_partidos", partido_id=100, hito="h", estado="en_vivo", periodo=3, reloj="2:31",
                 puntos_local=84, puntos_visita=81, por_periodo=Jsonb([]), jugadas=Jsonb([]))
        insertar(con, "vivo_jugadores", partido_id=100, jugador_id=10, equipo_id=1, titular=True, en_cancha=True, min=29, pts=24, reb=3,
                 ast=6, fg3=3, stl=0, blk=0, tov=1, faltas=1, tiros_metidos=8, tiros_intentados=15)
    de_gratis, de_pro = (api.get("/v1/seguidas", headers=q).json()["boletas"][0] for q in (gratis, pro))
    assert de_gratis["probAhora"] is None and de_gratis["jugadas"][0]["probAhora"] is None
    assert de_gratis["jugadas"][0]["actual"] == 24 and de_gratis["jugadas"][0]["estado"] == "en_vivo"
    assert 0 <= de_pro["probAhora"] <= 1


def test_la_boleta_se_liquida_y_libera_espacio(api, bd, gratis):
    for _ in range(3):
        assert seguir(api, gratis, GANADOR).status_code == 200
    with conectar(bd) as con:
        con.execute("update partidos set estado = 'final', marcador_local = 110, marcador_visita = 100 where id = 100")
        liquidar_boletas(con, [100])
    boletas = api.get("/v1/seguidas", headers=gratis).json()["boletas"]
    assert {b["resultado"] for b in boletas} == {"gana"} and boletas[0]["jugadas"][0]["actual"] == 10
    assert codigo(seguir(api, gratis, GANADOR)) == "partido_no_disponible"


def test_boletas_imposibles(api, pro):
    for jugadas in ([], [PTS] * 9, [{**PTS, "cuota": 0.9}], [{**PTS, "partidoId": 5}], [{**PTS, "jugadorId": 999}]):
        r = api.post("/v1/seguidas", headers=pro, json={"jugadas": jugadas, "nombre": None})
        assert 400 <= r.status_code < 500, r.text


# ---------- Base de datos


def test_cada_rol_solo_toca_lo_suyo(bd):
    with psycopg.connect(url_api(bd), autocommit=True) as con:
        for tabla in ("usuarios", "sesiones", "boletas", "invitaciones", "intentos_entrada"):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                con.execute(f"select 1 from {tabla}")  # noqa: S608
    with psycopg.connect(url_cuentas(bd), autocommit=True) as con:
        con.execute("select 1 from partidos")
        for orden in ("delete from picks", "update partidos set local_id = 1", "drop table usuarios", "create table x (a int)"):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                con.execute(orden)


def test_el_dueno_se_crea_una_sola_vez(bd):
    with conectar(bd) as con:
        assert crear_dueno(con, "hash-1") is True
        assert crear_dueno(con, "hash-2") is False
        assert [f["clave_hash"] for f in con.execute("select clave_hash from usuarios where rol = 'dueno'")] == ["hash-1"]


def test_las_claves_del_generador_anterior_siguen_sirviendo():
    # El formato de deploy/crear-secretos.sh: la contraseña actual del dueño no cambia.
    guardada = claves.cifrar(BUENA)
    assert guardada.startswith("scrypt$32768$8$1$") and claves.verificar(BUENA, guardada)
    assert not claves.verificar(BUENA + "x", guardada) and not claves.verificar(BUENA, "basura")


def test_la_semilla_no_deja_sesiones_viejas(bd, gratis):
    with conectar(bd) as con:
        assert con.execute("select vence > %s as ok from sesiones", (AHORA + timedelta(days=29),)).fetchone()["ok"]


def test_un_parlay_perdido_a_medias_no_destapa_lo_pendiente(api, bd, gratis):
    with conectar(bd) as con:
        con.execute("update parlays set resultado = 'pierde'")  # su jugada sigue pendiente
    vistos = [p["nombre"] for p in api.get(f"/v1/parlays?fecha={MANANA}", headers=gratis).json()["parlays"]]
    assert "Seguro" not in vistos


def test_seguir_y_borrar_no_saca_probabilidades_sin_fin(api, gratis, pro):
    def dar_vuelta(quien):
        r = seguir(api, quien, PTS)
        if r.status_code == 200:
            api.delete(f"/v1/seguidas/{r.json()['id']}", headers=quien)
        return r.status_code

    assert [dar_vuelta(gratis) for _ in range(12)] == [200] * 10 + [429] * 2
    assert {dar_vuelta(pro) for _ in range(12)} == {200}


def test_la_muestra_gratis_no_cambia_cuando_empiezan_los_partidos(api, bd, gratis):
    antes = {x["linea"] for x in api.get("/v1/cuotas", headers=gratis).json()["lineas"]}
    with conectar(bd) as con:
        con.execute("update partidos set inicio = now() - interval '1 minute' where id = 100")
    despues = {x["linea"] for x in api.get(f"/v1/cuotas?fecha={MANANA}", headers=gratis).json()["lineas"]}
    assert despues <= antes


def test_paga_lo_que_dijo_la_persona_y_descuenta_lo_devuelto(api, bd, gratis):
    cuerpo = {"jugadas": [PTS, GANADOR], "nombre": None, "cuota": 6.5}
    assert api.post("/v1/seguidas", headers=gratis, json=cuerpo).json()["cuota"] == pytest.approx(6.5)
    with conectar(bd) as con:
        con.execute("update partidos set estado = 'final', marcador_local = 110, marcador_visita = 100 where id = 100")
        liquidar_boletas(con, [100])
        # Sin estadísticas oficiales no se afirma que el jugador no jugó.
        assert [f["resultado"] for f in con.execute("select resultado from boleta_jugadas order by orden")] == ["pendiente", "gana"]
        insertar(con, "jugador_partidos", jugador_id=20, partido_id=100, temporada=2027, fecha=HOY, equipo_id=2, rival_id=1,
                 es_local=False, titular=True, min=30, pts=10, reb=5, ast=2, fg3=1, stl=0, blk=0, tov=1, fga=9, fta=2, uso=0.2)
        liquidar_boletas(con, [100])
    (boleta,) = api.get("/v1/seguidas", headers=gratis).json()["boletas"]
    assert [j["resultado"] for j in boleta["jugadas"]] == ["nula", "gana"]
    assert boleta["resultado"] == "gana" and boleta["cuota"] == pytest.approx(6.5 / 2.0)


def test_un_partido_pospuesto_se_devuelve_a_los_dos_dias(api, bd, gratis):
    assert seguir(api, gratis, GANADOR).status_code == 200
    with conectar(bd) as con:
        assert anular_abandonadas(con) == 0
        con.execute("update partidos set inicio = now() - interval '49 hours' where id = 100")
        assert anular_abandonadas(con) == 1
    (boleta,) = api.get("/v1/seguidas", headers=gratis).json()["boletas"]
    assert boleta["resultado"] == "nula" and boleta["cuota"] == 1
