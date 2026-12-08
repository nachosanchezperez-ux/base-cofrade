-- hc-despliegue: tolerante
-- HC-TEMPLOS-01 · Fase 1 (solo esquema). Aditiva y reversible; sin datos.
--
-- 1. `places.opening_hours`: horario estructurado del templo (franjas semanales,
--    temporadas, excepciones y fuente). Convive con `opening_hours_text`, que se
--    conserva intacto como texto publicado. Un único horario por templo: todas
--    las Hermandades con la misma `canonical_see_place_id` lo comparten.
-- 2. `public_holidays`: calendario oficial de festivos (autonómico y local), para
--    saber si «hoy» es festivo. Sin él, la web no calcula «Abierto ahora».
--
-- Tolerante: el código que lo lee degrada sin error si la columna o la tabla aún
-- no existen (consultas separadas que ignoran 42703/42P01/PGRST204/PGRST205).
--
-- Reversión: alter table public.places drop constraint places_opening_hours_shape;
--            alter table public.places drop column opening_hours;
--            drop table public.public_holidays;
begin;

alter table public.places add column opening_hours jsonb;
alter table public.places add constraint places_opening_hours_shape check (
  opening_hours is null
  or (jsonb_typeof(opening_hours) = 'object' and opening_hours->>'version' = '1')
);
comment on column public.places.opening_hours is
  'Horario estructurado del templo (HC-TEMPLOS-01, versión 1). Lo valida lib/temple-hours.js. El texto publicado sigue en opening_hours_text.';

create table public.public_holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  scope text not null check (scope in ('autonomico', 'local')),
  autonomous_community text,
  municipality_id uuid references public.municipalities(id) on delete cascade,
  source_label text,
  source_url text check (source_url is null or source_url ~ '^https?://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint public_holidays_scope_target check (
    (scope = 'local' and municipality_id is not null and autonomous_community is null)
    or (scope = 'autonomico' and municipality_id is null and autonomous_community is not null)
  )
);
comment on table public.public_holidays is
  'Festivos oficiales (BOJA) por comunidad autónoma y fiestas locales por municipio. Un año se considera cargado cuando tiene filas.';

create unique index public_holidays_regional_unique
  on public.public_holidays (autonomous_community, holiday_date) where scope = 'autonomico';
create unique index public_holidays_local_unique
  on public.public_holidays (municipality_id, holiday_date) where scope = 'local';

alter table public.public_holidays enable row level security;

grant select on public.public_holidays to anon;
grant select, insert, update, delete on public.public_holidays to authenticated;

create policy "Public holidays"
on public.public_holidays
for select
to anon, authenticated
using (true);

create policy "Editors can create public_holidays"
on public.public_holidays
for insert
to authenticated
with check ((select public.can_edit_panel()));

create policy "Editors can update public_holidays"
on public.public_holidays
for update
to authenticated
using ((select public.can_edit_panel()))
with check ((select public.can_edit_panel()));

create policy "Admins can delete public_holidays"
on public.public_holidays
for delete
to authenticated
using ((select public.can_admin_panel()));

commit;
