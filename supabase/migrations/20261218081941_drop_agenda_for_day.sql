-- HC-AGENDA-DIA-01: la Agenda usa su propia lectura (lib/supabase/agenda-cofrade.js).
-- Las funciones de la prueba del 18/12/2026 no las usa nada y se retiran.
drop function if exists public.agenda_day_counts(date, date);
drop function if exists public.agenda_for_day(date);
