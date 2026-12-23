-- Texto y no número: "0" y "00" son dorsales distintos.
alter table jugadores add column dorsal text check (dorsal ~ '^[0-9]{1,2}$');
