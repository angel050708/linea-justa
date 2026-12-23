-- Esquema inicial. Las migraciones se aplican en orden y una sola vez (tabla migraciones).
create table equipos (
  id integer primary key,
  abrev text not null, nombre text not null, ciudad text not null,
  color text not null, color_alt text not null
);

create table jugadores (
  id integer primary key,
  nombre text not null,
  posicion text not null check (posicion in ('G','F','C')),
  equipo_id integer not null references equipos,
  nombre_busqueda text not null
);
create index jugadores_equipo on jugadores (equipo_id);
create index jugadores_busqueda on jugadores (nombre_busqueda text_pattern_ops);

create table partidos (
  id bigint primary key,
  temporada integer not null,
  fecha date not null,
  inicio timestamptz not null,
  local_id integer not null references equipos,
  visita_id integer not null references equipos,
  estado text not null check (estado in ('programado','final')),
  marcador_local integer, marcador_visita integer,
  check (local_id <> visita_id)
);
create index partidos_fecha on partidos (fecha);

create table modelos (
  version text primary key,
  entrenado_en timestamptz not null,
  datos_hasta date not null,
  metricas jsonb not null,
  activo boolean not null default false
);
create unique index modelos_uno_activo on modelos (activo) where activo;

create table corridas (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('diaria','entrenamiento')),
  inicio timestamptz not null default now(),
  fin timestamptz,
  estado text not null default 'en_curso' check (estado in ('en_curso','ok','error')),
  version_modelo text references modelos,
  error text,
  fuentes jsonb not null default '[]'
);
create index corridas_inicio on corridas (inicio desc);

create table perfiles_equipo (
  equipo_id integer primary key references equipos,
  victorias integer not null, derrotas integer not null,
  ofensiva real not null, defensiva real not null, ritmo real not null,
  puesto_ofensiva integer not null, puesto_defensiva integer not null,
  ultimos text[] not null
);

create table defensa_posicion (
  ventana text not null check (ventana in ('temporada','15')),
  equipo_id integer not null references equipos,
  posicion text not null check (posicion in ('G','F','C','todas')),
  estadistica text not null,
  concede real not null, indice real not null, puesto integer not null,
  primary key (ventana, equipo_id, posicion, estadistica)
);

create table jugador_partidos (
  jugador_id integer not null references jugadores,
  partido_id bigint not null,
  temporada integer not null, fecha date not null,
  equipo_id integer not null, rival_id integer not null references equipos,
  es_local boolean not null, titular boolean not null,
  min real not null,
  pts integer not null, reb integer not null, ast integer not null, fg3 integer not null,
  stl integer not null, blk integer not null, tov integer not null,
  fga integer not null, fta integer not null, uso real,
  primary key (jugador_id, partido_id)
);
create index jugador_partidos_fecha on jugador_partidos (jugador_id, fecha desc);

create table lesiones (
  jugador_id integer primary key references jugadores,
  estado text not null check (estado in ('disponible','probable','dudoso','improbable','fuera')),
  motivo text, fuente text not null, actualizado timestamptz not null
);

create table proyecciones_partido (
  partido_id bigint primary key references partidos on delete cascade,
  corrida_id bigint not null references corridas,
  puntos_local real not null, puntos_visita real not null,
  margen real not null, total real not null,
  sigma_margen real not null, sigma_total real not null,
  prob_local real not null check (prob_local between 0 and 1), ritmo real not null,
  descanso_local integer, descanso_visita integer
);

create table proyecciones (
  partido_id bigint not null references partidos on delete cascade,
  jugador_id integer not null references jugadores,
  estadistica text not null,
  corrida_id bigint not null references corridas,
  equipo_id integer not null references equipos,
  rival_id integer not null references equipos,
  es_local boolean not null,
  media real not null, minutos real not null, prob_jugar real not null,
  estado_jugador text not null,
  pmf real[] not null,
  linea_referencia real not null, prob_mas real not null,
  promedio_temporada real not null, promedio_10 real not null,
  factores jsonb not null,
  primary key (partido_id, jugador_id, estadistica)
);
create index proyecciones_jugador on proyecciones (jugador_id);

-- Solo se agrega: cada captura queda para medir movimiento y cierre.
create table cuotas (
  id bigint generated always as identity primary key,
  partido_id bigint not null references partidos,
  jugador_id integer references jugadores,
  mercado text not null, linea real, lado text not null check (lado in ('mas','menos','local','visita')),
  casa text not null, cuota real not null check (cuota > 1),
  capturada timestamptz not null,
  unique nulls not distinct (partido_id, jugador_id, mercado, linea, lado, casa, capturada)
);
create index cuotas_partido on cuotas (partido_id, mercado);
create index cuotas_jugador on cuotas (jugador_id) where jugador_id is not null;

create table picks (
  id bigint generated always as identity primary key,
  corrida_id bigint not null references corridas,
  fecha date not null,
  partido_id bigint not null references partidos,
  jugador_id integer references jugadores,
  equipo_id integer references equipos,
  mercado text not null, lado text not null check (lado in ('mas','menos','local','visita')), linea real,
  tipo text not null check (tipo in ('valor','referencia')),
  prob_modelo real not null, prob_mercado real, prob_final real not null check (prob_final > 0 and prob_final < 1),
  cuota real, casa text, cuota_justa real not null, cuota_minima real not null,
  ev real, fraccion_banca real, confianza smallint not null check (confianza between 1 and 3),
  razones text[] not null,
  -- Un pick publicado no se borra. Si una corrida posterior deja de recomendarlo, sale de la lista pero sigue contando.
  vigente boolean not null default true,
  creado timestamptz not null default now(),
  resultado text not null default 'pendiente' check (resultado in ('pendiente','gana','pierde','nula')),
  valor_real real, cuota_cierre real, clv real, liquidado timestamptz,
  check (tipo = 'referencia' or cuota is not null),
  unique nulls not distinct (partido_id, jugador_id, mercado, lado, linea, tipo)
);
create index picks_fecha on picks (fecha);
create index picks_pendientes on picks (partido_id) where resultado = 'pendiente';

create table parlays (
  id bigint generated always as identity primary key,
  corrida_id bigint not null references corridas,
  fecha date not null,
  perfil text not null check (perfil in ('conservador','equilibrado','agresivo','mismo_partido')),
  nombre text not null,
  prob_conjunta real not null, prob_independiente real not null,
  cuota_justa real not null, cuota_minima real not null, cuota real, ev real,
  vigente boolean not null default true,
  creado timestamptz not null default now(),
  resultado text not null default 'pendiente' check (resultado in ('pendiente','gana','pierde','nula'))
);
create index parlays_fecha on parlays (fecha);

create table parlay_patas (
  parlay_id bigint not null references parlays on delete cascade,
  orden smallint not null,
  pick_id bigint not null references picks,
  primary key (parlay_id, orden),
  unique (parlay_id, pick_id)
);
create index parlay_patas_pick on parlay_patas (pick_id);

-- Uso de la cuota mensual de The Odds API.
create table uso_api (
  id bigint generated always as identity primary key,
  proveedor text not null, creditos integer not null, restantes integer, momento timestamptz not null default now()
);
