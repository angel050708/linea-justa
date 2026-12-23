# Línea Justa

Aplicación web que proyecta los partidos de la NBA, calcula la probabilidad de cada jugada y dice desde qué precio valdría la pena.

**[Abrir la demo](https://linea-justa-demo.207-244-239-52.sslip.io)**: no pide cuenta. Los jugadores, los marcadores y las cuotas son inventados.

![Portada con los partidos en vivo y las jugadas del día](docs/pantallas/hoy.png)

> *English: a full-stack NBA analytics app. A Python engine ingests daily data, trains player and game models, blends them with market
> prices and serves an internal API; a Next.js app shows live games, fair prices and parlays. The demo runs on made-up data.*

## La idea

Una jugada no es "Más de 24.5 puntos". Es "Más de 24.5 puntos **si pagan 1.92 o más**". Toda la aplicación gira alrededor de ese precio.

Al medir el modelo contra 18,900 precios reales que no había visto, el resultado fue claro: apostar solo con el modelo pierde entre 6 y 7 %.
Por eso el precio justo sale del mercado y el modelo solo lo ajusta un poco. La aplicación lo dice en pantalla y no promete ganancias.

## Qué hace

- **En vivo:** marcador, jugada a jugada, quién está en cancha y la probabilidad de ganar, actualizados cada 15 segundos.
- **Jugadas del día:** cuántas veces sale cada una de 100, cuánto paga y cuál sería el precio justo.
- **Parlays:** muestra cómo cada jugada que agregas achica la probabilidad, y toma en cuenta que las de un mismo partido se afectan entre sí.
- **Tu casa:** pegas las líneas de tu casa de apuestas como texto y te dice cuáles valen la pena.
- **¿Y si no juega?:** recalcula el partido completo sin un jugador.
- **Aciertos:** el historial de todo lo publicado, también lo que falló.

| | |
|---|---|
| ![Partido en vivo](docs/pantallas/en-vivo.png) | ![Jugadas del día](docs/pantallas/jugadas.png) |
| ![Ficha de un jugador](docs/pantallas/jugador.png) | ![Historial de aciertos](docs/pantallas/aciertos.png) |

<p>
  <img src="docs/pantallas/telefono-hoy.png" width="32%" alt="Portada en el teléfono">
  <img src="docs/pantallas/telefono-partido.png" width="32%" alt="Un partido en el teléfono">
  <img src="docs/pantallas/telefono-parlay.png" width="32%" alt="Un parlay de tres jugadas en el teléfono">
</p>

## Cómo está hecho

```mermaid
flowchart LR
  F[Datos públicos<br>y precios] --> M[Motor en Python<br>variables, modelos, mercado]
  V[Partidos en juego] --> S[Servicio en vivo<br>cada 15 s]
  M --> P[(PostgreSQL)]
  S --> P
  P --> A[API interna<br>FastAPI]
  A --> W[Web<br>Next.js]
```

| Parte | Con qué |
|---|---|
| Modelos | LightGBM para minutos y estadísticas, binomial negativa para la distribución y cópula gaussiana para las jugadas relacionadas |
| Datos | Polars, Parquet y PostgreSQL 18 |
| API | FastAPI, solo en la red interna |
| Web | Next.js 16, React 19 y TypeScript, con CSS propio, sin librería de componentes |
| Producción | Docker Compose y Caddy en un VPS |

Algunas decisiones:

- **Sin datos del futuro.** Ninguna variable usa información del propio partido, y la validación entrena con el pasado y prueba en la temporada siguiente.
- **Los permisos viven en la API.** La web nunca decide qué puede ver una persona; lo que está fuera de su plan ni siquiera viaja al navegador.
- **Si no se sabe, se dice.** Cuando la fuente no trae quién está en cancha, la pantalla no lo inventa. Un precio viejo o demasiado raro no cuenta.
- **Una sola regla visual.** El color avanza y la línea dice hasta dónde tiene que llegar. Sirve igual para un marcador, un precio o un historial.

El detalle está en [docs/diseno.md](docs/diseno.md) (modelo), [docs/diseno-ui.md](docs/diseno-ui.md) (interfaz) y [docs/contrato.ts](docs/contrato.ts) (API).

## Correrlo en tu computadora

La web funciona sola, con datos inventados. Necesitas Node 24 y pnpm:

```bash
cd web
pnpm install
APP_URL=http://localhost:3000 DATOS_DEMO=publica pnpm dev
```

En PowerShell, la última línea es:

```powershell
$env:APP_URL='http://localhost:3000'; $env:DATOS_DEMO='publica'; pnpm dev
```

## Pruebas

328 del motor, 115 de la web y 43 en el navegador, que incluyen accesibilidad en claro y oscuro.

```bash
cd web && pnpm test
pnpm build && pnpm exec playwright test
```

Las del motor (`python -m pytest` dentro de `motor/`) necesitan un PostgreSQL en `DATABASE_URL`.

## Sobre este repositorio

Es un proyecto personal. La versión que uso a diario es privada; aquí está el código, sin la configuración de mi servidor.
Es solo para mayores de 18 años, no coloca apuestas y no tiene relación con la NBA ni con ninguna casa de apuestas.

Hecho por Angel Alfredo Solano Juarez.
