# Línea Justa: diseño de la interfaz

Prototipo: `web/propuesta/index.html` (datos inventados). Reemplaza a las propuestas `diseno-a`, `diseno-b` y `diseno-c`.

## La idea: la línea manda
Una sola regla visual para toda la app: **el color avanza y la línea dice hasta dónde tiene que llegar**.

| Dónde | El color | La línea |
|---|---|---|
| Partido | los dos equipos, en la tira de abajo | probabilidad de ganar; al terminar, el ganador llena la franja |
| Jugada seguida | lo que lleva | lo que necesita ("Menos de": después de la línea va rayado en rojo) |
| Precio | cuántas veces sale de 100 | cuántas tendría que salir para no perder a ese precio (100 / cuota) |
| Quién paga más | cuánto se aleja cada casa | el precio justo |
| Con cuántos terminan | lo que llevan | punteada: es lo que se espera, no una meta |
| Jugador | sus últimos 10 | la línea de hoy |
| Defensas | lo que conceden | el promedio de la liga |
| Aciertos | lo que salió | lo que se esperaba |

Si algo nuevo no se puede contar así, primero se busca cómo; no se inventa otro tipo de gráfica.

## Color
Lo ponen los equipos. La interfaz es blanco y negro (`#fff` / `#000`), un gris de apoyo y dos señales: verde "paga de más / ya salió",
rojo "falló / límite". Sobre color de equipo el texto es siempre blanco: si el principal no da 4.5:1, se usa el alterno (Warriors: azul).
En oscuro, las barras suben de luminosidad sin perder tono (`oklch(from …)`).

## Letra
Sofia Sans para leer y Sofia Sans Extra Condensed 900 para números, nombres y títulos (OFL, servidas por nosotros).
Nada en mayúsculas sostenidas ni etiquetas encima de los títulos. El marcador es lo más grande de la pantalla.

## Orden
- Cinco secciones: Hoy, Jugadas, Mías, Explorar, Cuenta. Parlay no es sección: tocar un precio lo mete en la boleta, y desde ahí se sigue.
- Jugadas: Pagan de más, Si tu casa paga, Arriesgadas, Tu casa, Aciertos.
- Computadora: lo que pasa a la izquierda, de orilla a orilla; lo tuyo a la derecha, siempre visible.
- Teléfono, en Hoy: en vivo, las tuyas, los que faltan, la mejor de hoy, terminados.
- Los campos de color van a escuadra; solo lo que se toca tiene esquinas redondas.
- El precio es un botón: `+ 1.90`, y ya elegido `✓ 1.90` en negro. Junto al principal: hora en que se vio y cuánto se cobra por L 100.
- Aciertos muestra las últimas una por una y cuánto se habría ganado o perdido.
- El nombre y el marcador van siempre sobre el color de su equipo; el tamaño sale del ancho de la franja (`cqi`).
- Una frase por pantalla como máximo para explicar. Sin glosario.

## Movimiento
Solo se mueve lo que cambió. Con movimiento reducido, todo queda puesto de una vez.

| Qué | Cuándo | Cuánto |
|---|---|---|
| La línea corre | cambia la probabilidad | 800 ms |
| El color avanza | cambia lo que lleva o la probabilidad | 700 ms |
| Rueda el dígito | cambia un número | 420 ms, solo el que cambió |
| Cambio de pantalla | se toca un enlace | transición del navegador |
| Toque | se presiona un botón | 120 ms |

## Revisión
Un juez independiente la aprobó con siete cambios (22/12/2026), ya aplicados. `node propuesta/prueba.mjs` revisa animación, movimiento
reducido, armar y seguir un parlay, mover la línea, nombres largos de 320 a 1920 px y accesibilidad en claro y oscuro.

## En la web (hecho)
Base, menú, Hoy, Partido (antes, en vivo y terminado), entrada y las filas de jugadas y cuotas. `franja.tsx`, `medida.tsx`, `boton-precio.tsx`
y `explorador.tsx` son las piezas; `marco.module.css`, las dos columnas. Con las cuentas ya publicadas, el menú tiene las
cinco secciones de Orden; Aciertos quedó dentro de Explorar.

Propio de Línea Justa:
- **Las tuyas**: el parlay guardado en el teléfono, en vivo (`lib/mias.ts`). Sin cuenta. Pide solo los partidos que ya empezaron.
- **Cómo van las de hoy**: los picks publicados avanzando en vivo, con los que fallan a la vista.
- **Modo tele**: el marcador a pantalla completa, sin que se apague.
- **Compartir**: imagen del partido o de la jugada, dibujada en el teléfono (`lib/tarjeta.ts`). Siempre lleva "Es probabilidad, no garantía".
- **Racha** (6 puntos seguidos o más) y **qué necesita** el que va abajo. Son restas del marcador, no predicciones.

- **Escalera del parlay**: cada jugada achica el color ("Quedan 14 de 100"). El último peldaño usa la probabilidad conjunta de la API.
- **Veredicto de tres estados** en parlays (`juzgarParlay`): vale, casi, no. Nunca "no vale" junto a un saldo a favor sin explicarlo.
- **Portada del jugador**: si está jugando, sus números de esta noche en vivo; si no, los de la temporada.

- **Dorsal** (`ficha.tsx`): el número sobre el color de su equipo en las jugadas, y gigante en la portada del jugador. Es texto, porque
  "0" y "00" son distintos. Sin dorsal va la sigla.
- **Defensas y Jugadores** contestan una sola pregunta a la vez con barras del color de cada equipo; Defensas dice contra quién juegan hoy.
- **Aciertos** abre con "Salieron 55 de 100", lo que se ganaría o perdería con L 100 en cada una, y las últimas una por una. Lo técnico va plegado.

Con datos reales (`bash tools/ensayo.sh`, después de compilar) salió lo que el ejemplo escondía: la fuente en vivo no siempre dice quién está
en cancha ni de qué equipo es cada jugada, y un partido puede atrasarse. Correrlo antes de publicar cambios de pantallas.

## Falta en la API para construirlo
- La probabilidad del parlay sale de `POST /parlay/evaluar`: el prototipo solo multiplica, y eso engaña si son del mismo partido.
- `cuotaJusta` por línea en `/cuotas` (hoy trae `probFinal`; se puede calcular en la web).
