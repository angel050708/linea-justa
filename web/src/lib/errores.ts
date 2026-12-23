export type Falla = "sin_sesion" | "no_encontrado" | "invalido" | "saturado" | "caida" | "lenta" | "requiere_pro" | "limite_diario" | "prohibido" | "credenciales";

export const MENSAJES: Record<Falla, string> = {
  sin_sesion: "La sesión venció. Entra de nuevo.",
  no_encontrado: "Eso no existe o ya no está disponible.",
  invalido: "El motor no aceptó esos datos.",
  saturado: "Hay demasiadas consultas seguidas. Espera un minuto.",
  caida: "El motor de proyecciones no responde.",
  lenta: "El motor tardó demasiado en responder.",
  requiere_pro: "Esta función es del plan Pro.",
  limite_diario: "Se acabaron los usos gratis de hoy.",
  prohibido: "No tienes permiso para esto.",
  credenciales: "Usuario o contraseña incorrectos.",
};

export const ESTADOS: Record<Falla, number> = {
  sin_sesion: 401, no_encontrado: 404, invalido: 422, saturado: 429, caida: 503, lenta: 504, requiere_pro: 402, limite_diario: 429, prohibido: 403,
  // 401 le diría al navegador que la sesión venció, y aquí todavía no hay ninguna.
  credenciales: 422,
};

export class ErrorApi extends Error {
  constructor(
    readonly falla: Falla,
    mensaje = MENSAJES[falla],
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}
