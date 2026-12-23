/** Los primeros cuatro grupos de una IPv6, aunque venga comprimida: un mismo cliente dispone de toda su red /64. */
function red64(ip: string): string {
  const [inicio = "", fin] = ip.split("%")[0]!.split("::");
  const izquierda = inicio ? inicio.split(":") : [];
  const derecha = fin ? fin.split(":") : [];
  const ceros = fin === undefined ? [] : Array<string>(Math.max(0, 8 - izquierda.length - derecha.length)).fill("0");
  return [...izquierda, ...ceros, ...derecha].slice(0, 4).map((grupo) => grupo.toLowerCase().replace(/^0+(?=.)/, "")).join(":");
}

/** El último salto de X-Forwarded-For lo escribe nuestro Caddy; los anteriores los puede inventar el cliente. */
export function ipDe(cabeceras: { get(nombre: string): string | null }): string {
  const ip = cabeceras.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "desconocida";
  return ip.includes(":") && !ip.includes(".") ? red64(ip) : ip;
}
