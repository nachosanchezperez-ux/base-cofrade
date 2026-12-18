-- Aplicada el 18/12/2026 desde la propuesta de agenda. La web no la usa: la Agenda
-- lee de lib/supabase/agenda-cofrade.js. Retirada en la migración siguiente (drop_agenda_for_day).

-- Agenda del día: une cultos (cult_occurrences), convocatorias y conciertos (events)
-- y salidas (outings) en una sola lista con lo que la pantalla necesita.
-- SECURITY INVOKER: respeta el RLS de cada tabla, igual que una consulta normal.

create or replace function public.agenda_for_day(p_date date)
returns table (
  id text,
  source text,              -- cult | event | outing
  kind text,                -- besamanos | culto | concierto | ensayo | salida
  kind_label text,          -- tipo tal como está en la base: Triduo, iguala, ...
  title text,
  brotherhood_name text,
  brotherhood_slug text,
  crest_url text,
  place_name text,
  time_text text,
  start_time time,
  start_date date,
  end_date date,
  image_path text,          -- ruta dentro del bucket hilo-media
  event_status text
)
language sql
stable
security invoker
set search_path = public
as $$
  with cult_rows as (
    select
      'cult:' || o.id,
      'cult',
      case when c.cult_type ilike '%besamanos%' or c.cult_type ilike '%besapi%'
           then 'besamanos' else 'culto' end,
      c.cult_type,
      coalesce(o.title_override, c.title),
      coalesce(b.popular_name, be.name),
      be.slug,
      b.crest_path,
      coalesce(pd.name, po.name, pc.name, c.place_text),
      coalesce(d.time_text, c.time_text),
      d.start_time,
      o.start_date,
      coalesce(o.end_date, o.start_date),
      coalesce(
        (select ma.storage_path from cult_media cm
           join media_assets ma on ma.id = cm.media_asset_id
          where cm.cult_id = c.id
          order by cm.is_cover desc, cm.sort_order limit 1),
        (select ma.storage_path from entity_media em
           join media_assets ma on ma.id = em.media_asset_id
          where em.entity_id = c.image_entity_id
          order by em.is_cover desc, em.sort_order limit 1)
      ),
      o.event_status
    from cult_occurrences o
    join cults c on c.id = o.cult_id
    left join cult_occurrence_days d
      on d.cult_occurrence_id = o.id and d.celebration_date = p_date
    left join places pd on pd.id = d.place_id
    left join places po on po.id = o.place_id
    left join places pc on pc.id = c.place_id
    left join brotherhoods b on b.entity_id = c.brotherhood_entity_id
    left join entities be on be.id = c.brotherhood_entity_id
    where o.status = 'published'
      and p_date between o.start_date and coalesce(o.end_date, o.start_date)
      -- si el culto tiene días detallados, solo cuenta cuando hay fila para este día
      and (d.id is not null
           or not exists (select 1 from cult_occurrence_days x where x.cult_occurrence_id = o.id))
  ),
  event_rows as (
    select
      'event:' || e.entity_id,
      'event',
      case e.event_category when 'concert' then 'concierto' else 'ensayo' end,
      e.event_type,
      en.name,
      coalesce(b.popular_name, be.name),
      be.slug,
      b.crest_path,
      coalesce(pl.name, e.location_text),
      coalesce(e.time_text,
               to_char(e.start_time, 'HH24:MI') || coalesce('–' || to_char(e.end_time, 'HH24:MI'), '')),
      e.start_time,
      e.event_date,
      e.event_date,
      (select ma.storage_path from entity_media em
         join media_assets ma on ma.id = em.media_asset_id
        where em.entity_id = e.entity_id
        order by em.is_cover desc, em.sort_order limit 1),
      e.event_status
    from events e
    join entities en on en.id = e.entity_id
    left join places pl on pl.id = e.place_id
    left join brotherhoods b on b.entity_id = e.brotherhood_entity_id
    left join entities be on be.id = e.brotherhood_entity_id
    where en.status = 'published'
      and e.event_category in ('concert', 'crew_call')
      and e.event_date = p_date
  ),
  outing_rows as (
    select
      'outing:' || ou.id,
      'outing',
      'salida',
      coalesce(ou.outing_subtype, ou.outing_type),
      ou.title,
      coalesce(b.popular_name, be.name),
      be.slug,
      b.crest_path,
      coalesce(op.name, ou.origin_text),
      to_char(ou.departure_time, 'HH24:MI') || coalesce('–' || to_char(ou.return_time, 'HH24:MI'), ''),
      ou.departure_time,
      ou.outing_date,
      coalesce(ou.return_date, ou.outing_date),
      ou.hero_image_path,
      ou.event_status
    from outings ou
    left join places op on op.id = ou.origin_place_id
    left join brotherhoods b on b.entity_id = ou.brotherhood_entity_id
    left join entities be on be.id = ou.brotherhood_entity_id
    where ou.status = 'published'
      and ou.outing_date = p_date
  )
  select * from cult_rows
  union all select * from event_rows
  union all select * from outing_rows
  order by 11 nulls last, 5;
$$;

-- Número de actos por día, para los puntos de la semana.
create or replace function public.agenda_day_counts(p_from date, p_to date)
returns table (day date, total integer)
language sql
stable
security invoker
set search_path = public
as $$
  select g.d::date, (select count(*)::int from public.agenda_for_day(g.d::date))
  from generate_series(p_from, p_to, interval '1 day') as g(d)
  where p_to - p_from <= 31;
$$;

grant execute on function public.agenda_for_day(date) to anon, authenticated;
grant execute on function public.agenda_day_counts(date, date) to anon, authenticated;
