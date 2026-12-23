/** Forma del token que entrega la API: 32 bytes en base64url. Que tenga la forma no dice que sirva: eso lo decide la API en cada pedido. */
const FORMA = /^[\w-]{43}$/;
export const conFormaDeToken = (valor: string | undefined): valor is string => FORMA.test(valor ?? "");
