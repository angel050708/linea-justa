-- Seguir jugadas también tiene un tope diario en el plan gratis.
alter table uso_diario drop constraint uso_diario_funcion_check;
alter table uso_diario add constraint uso_diario_funcion_check check (funcion in ('tu_casa','sugerir','escenario','seguir'));
