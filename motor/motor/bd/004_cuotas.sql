-- Precio vigente de cada jugada en cada casa. `cuotas` guarda solo los cambios.
create table cuotas_vigentes (
  partido_id bigint not null references partidos on delete cascade,
  jugador_id integer references jugadores,
  mercado text not null, linea real, lado text not null check (lado in ('mas','menos','local','visita')),
  casa text not null,
  cuota real not null check (cuota > 1),
  apertura real not null check (apertura > 1),
  disponible real,
  vista timestamptz not null,
  constraint cuotas_vigentes_jugada unique nulls not distinct (partido_id, jugador_id, mercado, linea, lado, casa)
);
create index cuotas_vigentes_jugador on cuotas_vigentes (jugador_id) where jugador_id is not null;

-- Un renglón por lado de cada línea con precio, ya evaluado. Se rehace en cada captura.
create table lineas_mercado (
  id bigint generated always as identity primary key,
  partido_id bigint not null references partidos on delete cascade,
  jugador_id integer references jugadores,
  equipo_id integer references equipos,
  fecha date not null,
  mercado text not null, lado text not null, linea real,
  prob_modelo real not null, prob_mercado real, prob_final real not null check (prob_final > 0 and prob_final < 1),
  mejor_cuota real not null, mejor_casa text not null,
  cuota_minima real not null, ev real not null, fraccion_banca real not null, movimiento real,
  constraint lineas_mercado_jugada unique nulls not distinct (partido_id, jugador_id, mercado, lado, linea)
);
create index lineas_mercado_ev on lineas_mercado (fecha, ev desc);
create index lineas_mercado_jugador on lineas_mercado (jugador_id) where jugador_id is not null;

create table capturas (
  id bigint generated always as identity primary key,
  momento timestamptz not null default now(),
  casa text not null, jugadas integer not null, cambios integer not null, sin_emparejar integer not null default 0,
  error text
);
create index capturas_momento on capturas (momento desc);

alter table parlays add column cuota_objetivo real;
alter table parlays add column casa text;
alter table parlays drop constraint parlays_perfil_check;
alter table parlays add constraint parlays_perfil_check
  check (perfil in ('conservador','equilibrado','agresivo','mismo_partido','por_cuota'));

create table contra_mercado (
  id boolean primary key default true check (id),
  medido timestamptz not null default now(),
  datos jsonb not null
);

-- `pmf` pasa a ser la distribución final (mercado con ajuste del modelo). La del modelo se conserva aparte.
alter table proyecciones add column pmf_modelo real[];
alter table proyecciones add column con_mercado boolean not null default false;
alter table proyecciones_partido add column margen_final real;
alter table proyecciones_partido add column total_final real;
alter table proyecciones_partido add column prob_local_final real check (prob_local_final between 0 and 1);

-- El historial se mide con el primer precio que se publicó; `cuota` sigue al mercado mientras el pick está vigente.
alter table picks add column cuota_publicada real;
alter table picks add column casa_publicada text;
-- Patas que solo existen dentro de un parlay: no son picks recomendados ni cuentan como tales.
alter table picks add column solo_parlay boolean not null default false;
-- Lo que paga esa pata dentro del parlay: el mismo pick puede publicarse aparte con otro precio, o sin precio.
alter table parlay_patas add column cuota real;
