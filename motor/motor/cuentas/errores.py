"""Lo que se le puede decir a quien llama. La API lo convierte en el cuerpo de error uniforme."""


class Rechazado(Exception):
    def __init__(self, estado: int, codigo: str, mensaje: str) -> None:
        super().__init__(codigo)
        self.estado, self.codigo, self.mensaje = estado, codigo, mensaje


def credenciales() -> Rechazado:
    """La misma respuesta exista o no la cuenta."""
    return Rechazado(401, "credenciales_invalidas", "Usuario o contraseña incorrectos.")


def sin_sesion() -> Rechazado:
    return Rechazado(401, "sin_sesion", "Inicia sesión para continuar.")


def demasiados_intentos() -> Rechazado:
    return Rechazado(429, "demasiados_intentos", "Demasiados intentos. Espera unos minutos.")


def requiere_pro(mensaje: str = "Esta función es del plan Pro.") -> Rechazado:
    return Rechazado(402, "requiere_pro", mensaje)


def limite_diario() -> Rechazado:
    return Rechazado(429, "limite_diario", "Se acabaron los usos gratis de hoy.")


def invalido(codigo: str, mensaje: str) -> Rechazado:
    return Rechazado(422, codigo, mensaje)


def prohibido(codigo: str = "prohibido", mensaje: str = "No tienes permiso para esto.") -> Rechazado:
    return Rechazado(403, codigo, mensaje)


def ocupado() -> Rechazado:
    return Rechazado(503, "no_disponible", "Servicio ocupado. Intenta en un momento.")
