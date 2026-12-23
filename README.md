# Línea Justa

Línea Justa es una página web que analiza los partidos de la NBA. Calcula qué tan probable es cada jugada y dice desde qué precio valdría la pena. También sigue los partidos en vivo.

**[Ver la demo en vivo](https://linea-justa-demo.207-244-239-52.sslip.io)**. Entras sin crear cuenta. Los jugadores, los marcadores y los precios son inventados.

![Portada con los partidos en vivo y las jugadas del día](docs/pantallas/hoy.png)

## La idea

Casi todas las páginas de pronósticos dicen "Más de 24.5 puntos" y ya. Aquí la respuesta completa es "Más de 24.5 puntos **si pagan 1.92 o más**". Un precio de 1.92 significa que por cada 100 que pones recibes 192 si aciertas. La misma jugada puede ser buena a un precio y mala a otro.

La página no promete ganancias. Comparé el modelo con 18,900 precios reales que no había visto, y apostar solo con lo que dice el modelo pierde entre 6 y 7 %. Por eso el precio justo sale del mercado y el modelo solo lo ajusta un poco.

## Qué puedes hacer

### Seguir los partidos en vivo

Ves el marcador, la última jugada, quién está en cancha y la probabilidad de ganar de cada equipo. Se actualiza cada 15 segundos.

![Partido en vivo](docs/pantallas/en-vivo.png)

### Ver las jugadas del día

Cada jugada muestra cuántas veces saldría de cada 100, cuánto pagan y cuál sería el precio justo. La barra de color es la probabilidad y la línea negra marca hasta dónde tiene que llegar para que valga la pena.

![Jugadas del día](docs/pantallas/jugadas.png)

### Armar un parlay

Un parlay junta varias jugadas y solo gana si salen todas. La página muestra cómo baja la probabilidad con cada una que agregas. También toma en cuenta que las jugadas de un mismo partido se afectan entre sí.

### Revisar a un jugador

La ficha reúne lo que se espera de él en su próximo partido. También puedes preguntar qué pasa si alguien no juega, y el partido se calcula de nuevo sin esa persona.

![Ficha de un jugador](docs/pantallas/jugador.png)

### Comparar con tu casa de apuestas

Pegas como texto las líneas que te ofrecen y la página te dice cuáles valen la pena.

### Revisar los aciertos

Todo lo que se publica queda guardado, también lo que falló.

![Historial de aciertos](docs/pantallas/aciertos.png)

### Usarla en el teléfono

<p>
  <img src="docs/pantallas/telefono-hoy.png" width="32%" alt="Portada en el teléfono">
  <img src="docs/pantallas/telefono-partido.png" width="32%" alt="Un partido en el teléfono">
  <img src="docs/pantallas/telefono-parlay.png" width="32%" alt="Un parlay de tres jugadas en el teléfono">
</p>

## Cómo funciona por dentro

1. Cada día el motor descarga resultados, lesiones y precios de fuentes públicas.
2. Con eso calcula cuántos minutos jugará cada jugador y qué números puede lograr.
3. Compara su cálculo con los precios del mercado y obtiene el precio justo.
4. Guarda todo en la base de datos. Durante los partidos, otro servicio agrega lo que va pasando.
5. La página web pide esos datos a una API interna y los muestra.

El motor aprende solo con partidos anteriores al que va a calcular, para no hacer trampa con datos del futuro. Cuando falta un dato, la pantalla lo dice en vez de inventarlo.

El motor está hecho en Python con LightGBM y la API con FastAPI. La web usa Next.js, React y TypeScript, y los datos se guardan en PostgreSQL. Todo corre con Docker en un servidor propio.

## Probarlo en tu computadora

La web funciona sola con datos inventados, así que no hace falta instalar el motor ni la base de datos. Los comandos son para PowerShell en Windows. Necesitas [Node.js](https://nodejs.org) 24 o más nuevo y [pnpm](https://pnpm.io).

**1. Descarga el proyecto y entra a la carpeta de la web.**

```powershell
git clone https://github.com/angel050708/linea-justa.git
cd linea-justa/web
```

**2. Instala las piezas que usa el proyecto.**

```powershell
pnpm install
```

**3. Enciende la página con los datos inventados.**

```powershell
$env:APP_URL='http://localhost:3000'; $env:DATOS_DEMO='publica'; pnpm dev
```

Abre <http://localhost:3000> en el navegador.

## Para quien quiera ver más

El [diseño del modelo](docs/diseno.md) explica las cuentas y cómo se midieron. El [diseño de la interfaz](docs/diseno-ui.md) cuenta las decisiones visuales y el [contrato](docs/contrato.ts) describe los datos que entrega la API.

Las pruebas de la web se corren con `pnpm test` dentro de `web`. Las del motor se corren con `python -m pytest` dentro de `motor` y necesitan un PostgreSQL en `DATABASE_URL`.

## Sobre este proyecto

Es un proyecto personal. La versión que uso a diario es privada y aquí está el código sin la configuración de mi servidor. Es solo para mayores de 18 años, no coloca apuestas y no tiene relación con la NBA ni con ninguna casa de apuestas.

Hecho por Angel Alfredo Solano Juarez.
