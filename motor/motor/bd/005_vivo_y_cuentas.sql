-- Marcador y estadísticas del momento. Las escribe el proceso `vivo`; al terminar el partido quedan como última foto.
create table vivo_partidos (
  partido_id bigint primary key references partidos on delete cascade,
  hito text not null,
  estado text not null check (estado in ('programado','en_vivo','descanso','final')),
  periodo smallint not null default 0, reloj text not null default '',
  puntos_local integer not null default 0, puntos_visita integer not null default 0,
  posesion text check (posesion in ('local','visita')), ultima_jugada text,
  prob_local real, atrasado boolean not null default false,
  por_periodo jsonb not null default '[]', jugadas jsonb not null default '[]',
  actualizado timestamptz not null default now()
);
create table vivo_jugadores (
  partido_id bigint not null references vivo_partidos on delete cascade,
  jugador_id integer not null references jugadores,
  equipo_id integer not null references equipos,
  titular boolean not null, en_cancha boolean,
  min real not null, pts integer not null, reb integer not null, ast integer not null, fg3 integer not null,
  stl integer not null, blk integer not null, tov integer not null, faltas integer not null,
  tiros_metidos integer not null, tiros_intentados integer not null,
  proyeccion jsonb,
  primary key (partido_id, jugador_id)
);
-- Identificador de cada jugador en Kalshi.
create table jugadores_externos (
  externo text primary key, jugador_id integer not null references jugadores, visto timestamptz not null default now()
);

alter table picks drop constraint picks_tipo_check;
alter table picks add constraint picks_tipo_check check (tipo in ('valor','referencia','arriesgado'));

create table usuarios (
  id bigint generated always as identity primary key,
  usuario text not null unique check (usuario ~ '^[a-z0-9_.]{3,30}$'),
  nombre text not null check (length(nombre) between 1 and 60),
  correo text check (length(correo) <= 254),
  clave_hash text not null,
  rol text not null default 'persona' check (rol in ('persona','dueno')),
  suspendida boolean not null default false,
  mayor_de_edad timestamptz not null default now(),
  creado timestamptz not null default now(), ultima_visita timestamptz
);
create unique index usuarios_correo on usuarios (lower(correo)) where correo is not null;

create table sesiones (
  token_hash bytea primary key,  -- sha256 del token: la base nunca guarda el token
  usuario_id bigint not null references usuarios on delete cascade,
  creada timestamptz not null default now(), vence timestamptz not null
);
create index sesiones_usuario on sesiones (usuario_id);

create table invitaciones (
  codigo text primary key, usos integer not null check (usos > 0), usados integer not null default 0 check (usados <= usos),
  dias_pro integer not null default 0 check (dias_pro between 0 and 90),
  vence timestamptz, creada_por bigint not null references usuarios, creada timestamptz not null default now()
);

create table suscripciones (
  id bigint generated always as identity primary key,
  usuario_id bigint not null references usuarios on delete cascade,
  origen text not null check (origen in ('manual','invitacion','pasarela')),
  referencia text, desde timestamptz not null default now(), hasta timestamptz not null check (hasta > desde),
  creada_por bigint references usuarios on delete set null, creada timestamptz not null default now()
);
create index suscripciones_usuario on suscripciones (usuario_id, hasta desc);
-- Un aviso de pago repetido por la pasarela no debe sumar dos veces.
create unique index suscripciones_pago on suscripciones (referencia) where origen = 'pasarela';

create table uso_diario (
  usuario_id bigint not null references usuarios on delete cascade,
  dia date not null, funcion text not null check (funcion in ('tu_casa','sugerir','escenario')),
  cuenta integer not null default 0,
  primary key (usuario_id, dia, funcion)
);
create table intentos_entrada (
  id bigint generated always as identity primary key,
  llave text not null, momento timestamptz not null default now()
);
create index intentos_entrada_llave on intentos_entrada (llave, momento);

create table boletas (
  id bigint generated always as identity primary key,
  usuario_id bigint not null references usuarios on delete cascade,
  nombre text check (length(nombre) <= 60), creada timestamptz not null default now(),
  cuota real not null check (cuota > 1), prob_inicial real not null,
  resultado text not null default 'pendiente' check (resultado in ('pendiente','gana','pierde','nula'))
);
create index boletas_usuario on boletas (usuario_id, creada desc);
create table boleta_jugadas (
  boleta_id bigint not null references boletas on delete cascade, orden smallint not null,
  partido_id bigint not null references partidos, jugador_id integer references jugadores, equipo_id integer references equipos,
  mercado text not null, lado text not null check (lado in ('mas','menos','local','visita')), linea real,
  cuota real not null check (cuota > 1), prob_inicial real not null,
  resultado text not null default 'pendiente' check (resultado in ('pendiente','gana','pierde','nula')), valor_real real,
  primary key (boleta_id, orden)
);
create index boleta_jugadas_partido on boleta_jugadas (partido_id) where resultado = 'pendiente';
