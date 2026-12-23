"""Traduce los motivos de lesión de los reportes. Lo que no reconoce lo deja como viene."""

import re

FIJOS = {
    "rest": "Descanso",
    "illness": "Enfermedad",
    "personal": "Motivos personales",
    "personal reasons": "Motivos personales",
    "not with team": "No está con el equipo",
    "g league - two-way": "Liga G (contrato dual)",
    "g league - on assignment": "Asignado a la Liga G",
    "league suspension": "Suspendido",
    "suspension": "Suspendido",
    "coach's decision": "Decisión del entrenador",
    "return to competition reconditioning": "Recuperando ritmo",
    "concussion protocol": "Protocolo de conmoción",
    "trade pending": "Traspaso pendiente",
}
PARTES = {
    "patellar tendon": "Tendón rotuliano",
    "plantar fascia": "Fascia plantar",
    "lower leg": "Pierna",
    "low back": "Espalda baja",
    "lower back": "Espalda baja",
    "achilles tendon": "Tendón de Aquiles",
    "achilles": "Tendón de Aquiles",
    "hamstring": "Isquiotibial",
    "quadriceps": "Cuádriceps",
    "quad": "Cuádriceps",
    "abdominal": "Abdomen",
    "abductor": "Abductor",
    "adductor": "Aductor",
    "shoulder": "Hombro",
    "pectoral": "Pectoral",
    "forearm": "Antebrazo",
    "oblique": "Oblicuo",
    "soleus": "Sóleo",
    "meniscus": "Menisco",
    "finger": "Dedo de la mano",
    "thumb": "Pulgar",
    "ankle": "Tobillo",
    "wrist": "Muñeca",
    "elbow": "Codo",
    "groin": "Ingle",
    "glute": "Glúteo",
    "thigh": "Muslo",
    "knee": "Rodilla",
    "calf": "Pantorrilla",
    "foot": "Pie",
    "heel": "Talón",
    "back": "Espalda",
    "neck": "Cuello",
    "hand": "Mano",
    "nose": "Nariz",
    "head": "Cabeza",
    "shin": "Espinilla",
    "rib": "Costilla",
    "acl": "Ligamento cruzado anterior",
    "mcl": "Ligamento colateral",
    "hip": "Cadera",
    "toe": "Dedo del pie",
    "eye": "Ojo",
    "leg": "Pierna",
    "arm": "Brazo",
}
TIPOS = {
    "injury management": "manejo de carga",
    "injury recovery": "en recuperación",
    "bone bruise": "contusión ósea",
    "stress fracture": "fractura por estrés",
    "surgery": "cirugía",
    "arthroscopy": "artroscopia",
    "impingement": "pinzamiento",
    "tendinopathy": "tendinopatía",
    "tendinitis": "tendinitis",
    "inflammation": "inflamación",
    "contusion": "contusión",
    "soreness": "molestia",
    "tightness": "rigidez",
    "fracture": "fractura",
    "stinger": "pinzamiento nervioso",
    "sprain": "esguince",
    "strain": "distensión",
    "spasms": "espasmos",
    "effusion": "derrame",
    "repair": "reparación",
    "bruise": "golpe",
    "splint": "férula",
    "tear": "desgarro",
}
LADOS = {"left": "izq.", "right": "der."}


def _primero(tabla: dict[str, str], texto: str) -> str | None:
    return next((v for k, v in tabla.items() if re.search(rf"\b{re.escape(k)}\b", texto)), None)


def traducir(motivo: str | None) -> str | None:
    if not motivo:
        return None
    limpio = re.sub(r"^injury/illness\s*-\s*", "", motivo.strip(), flags=re.I)
    texto = re.sub(r"[;/,]", " ", limpio.lower())
    if fijo := FIJOS.get(limpio.lower().strip(" ;")):
        return fijo
    parte, tipo = _primero(PARTES, texto), _primero(TIPOS, texto)
    if parte is None:
        return limpio
    lado = _primero(LADOS, texto)
    return parte + (f" {lado}" if lado else "") + (f": {tipo}" if tipo else "")
