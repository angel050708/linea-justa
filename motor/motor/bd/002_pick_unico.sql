-- Una jugada es una sola aunque pase de referencia a valor al aparecer una cuota: así no cuenta doble.
alter table picks drop constraint picks_partido_id_jugador_id_mercado_lado_linea_tipo_key;
alter table picks add constraint picks_jugada unique nulls not distinct (partido_id, jugador_id, mercado, lado, linea);
