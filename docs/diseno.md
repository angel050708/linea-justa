# Línea Justa: diseño

Plataforma privada que cada día proyecta los partidos de la NBA, calcula la probabilidad real de cada línea y dice a qué precio valdría la pena.

## La idea central

Un pick no es "Más de 24.5". Es "Más de 24.5, si pagan 1.92 o más". Todo el sistema gira en torno a la **cuota mínima**: el precio desde el que la jugada tiene valor esperado positivo. Sirve con cualquier casa, aunque no tengamos sus cuotas.

## Fuentes

| Dato | Fuente | Frecuencia |
|---|---|---|
| Box scores, calendario, rosters | sportsdataverse (`espn_nba_*`) | diaria, ~12:30 UTC |
| Reporte oficial de lesiones (2019 a hoy, con hora) | sportsdataverse (`nba_stats_injury_report`) | diaria |
| Lesiones del día | sportsdataverse (`espn_nba_injuries`) | diaria, ~07:00 UTC |
| Cuotas de partido (ganador, hándicap, total) | sportsdataverse (`yahoo_nba_odds`, `espn_nba_event_odds`) | diaria |
| Cuotas de props por jugador | The Odds API, con clave propia | opcional |

ESPN y NBA.com rechazan la IP del VPS. No se rodea ese bloqueo: se usan los conjuntos que sportsdataverse publica en GitHub.

**No hay histórico gratuito de líneas de props.** Por eso no se puede medir un ROI pasado de props. Se mide la calibración fuera de muestra y se registra cada pick desde el primer día.

## Modelo

1. **Minutos.** LightGBM sobre minutos recientes, titularidad, descanso, bajas reportadas y paliza esperada.
2. **Estadísticas.** Un modelo de Poisson por estadística (pts, reb, ast, fg3, stl, blk, tov). Entradas: tasa por minuto con contracción, minutos proyectados fuera de muestra, ritmo, lo que concede el rival por posición, historial contra el rival (contraído), bajas de compañeros y su carga, descanso, localía.
3. **Distribución.** Binomial negativa con dispersión ajustada fuera de muestra. Se guarda la PMF completa.
4. **Combinadas (PRA, PR, PA, RA) y parlays.** Cópula gaussiana con correlaciones medidas en los residuos: mismo jugador, compañeros y rivales.
5. **Partido.** Fuerza ofensiva y defensiva ajustada por rival, con peso a lo reciente, bajas y descanso: margen, total y probabilidad de ganar.
6. **Mercado.** Quitar margen por casa, mediana entre casas y mezcla en log-odds modelo/mercado. Valor solo si EV supera el umbral después de mezclar.

Validación caminando hacia adelante por temporada: se entrena con el pasado y se prueba en la siguiente. Se compara contra promedio de temporada, últimos 10 y el método multiplicativo de Excel LADZ.

## El modelo contra el mercado (medido el 2026-12-23)

Contra 18,900 precios reales de puntos en Kalshi, una hora antes de cada partido de noviembre y diciembre de 2026 y con
un modelo que no había visto la temporada: apostar solo por el modelo pierde 6-7 %, y al mezclarlos el peso óptimo del
modelo es de 8-12 %. Por eso:

- El **precio justo** sale del mercado (Kalshi y Polymarket, sin margen), con el modelo como ajuste pequeño.
- Hay **valor** cuando una casa paga más que ese precio justo. Buscar esa casa es el trabajo del sistema.
- El modelo solo se usa sin mezclar cuando no hay ningún precio, y se avisa.
- Los pesos se vuelven a medir cada semana y se muestran en Aciertos.

## Reglas de honestidad del producto

- "Valor" solo se usa con cuota real. Sin cuota, el pick es "de referencia" y muestra su cuota mínima.
- Un parlay muestra su probabilidad conjunta, nunca solo el pago.
- El historial incluye todo lo publicado. Nada se borra.
- Kelly fraccionado (un cuarto), con tope de 2 % por jugada.
- El sistema no coloca apuestas.

## Piezas

- `motor/` Python: datos, variables, modelos, mercado, picks, tubería y API (FastAPI, solo red interna).
- `web/` Next.js: única puerta pública, con acceso por contraseña.
- PostgreSQL 18 propio. Los históricos quedan en Parquet, en un volumen.
- `tareas`: contenedor que actualiza cada día y reentrena cada semana.

Todo en Docker en el VPS, con red, base, volúmenes y secretos propios. Solo comparte el Caddy de entrada.
