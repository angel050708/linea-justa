-- Momento en que se vio la cuota publicada: el cierre tiene que ser posterior.
alter table picks add column precio_en timestamptz not null default now();
