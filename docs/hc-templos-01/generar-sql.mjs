#!/usr/bin/env node
// Genera el lote para revisión sin conectarse a Supabase.
import { readFile, writeFile } from 'node:fs/promises'
import { normalizeOpeningHours } from '../../lib/temple-hours.js'
import { PUBLIC_HOLIDAYS, STRUCTURED_TEMPLES } from './horarios-estructurados.mjs'

const baseline = JSON.parse(await readFile(new URL('./revision-2026-12-08.json', import.meta.url), 'utf8'))
const places = STRUCTURED_TEMPLES.map(({ slug, hours }) => {
  const { value, errors } = normalizeOpeningHours(hours)
  if (errors.length || !value || !baseline[slug]) throw new Error(`Revisar ${slug}: ${errors.join(' ')}`)
  return { slug, ...baseline[slug], hours: value }
})
const holidays = Object.values(PUBLIC_HOLIDAYS).flatMap((group) =>
  group.items.map(([date, name]) => ({
    date, name, municipality: group.municipalitySlug ?? null, source_label: group.sourceLabel, source_url: group.source,
  })),
)
const literal = (value) => "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb"
const sql = `-- HC-TEMPLOS-01 · Propuesta verificada el 8 de diciembre de 2026.
-- Ejecutar solo tras un dry-run actualizado y autorización de Dirección.
begin;
do $hc$
declare
  target record;
  current_place public.places%rowtype;
  holiday record;
  local_id uuid;
  actual public.public_holidays%rowtype;
  changed_places uuid[] := '{}';
  changed_holidays uuid[] := '{}';
  new_id uuid;
begin
  for target in select * from jsonb_to_recordset(${literal(places)})
    as r(id uuid, slug text, previous_text_md5 text, previous_verified_at date, replacement_text text, hours jsonb)
    order by id
  loop
    select * into strict current_place from public.places where id = target.id and slug = target.slug for update;
    if current_place.opening_hours = target.hours and current_place.opening_hours_verified_at = date '2026-12-08'
       and (case when target.replacement_text is null then md5(current_place.opening_hours_text) = target.previous_text_md5
                else current_place.opening_hours_text = target.replacement_text end) then
      continue;
    end if;
    if current_place.opening_hours is not null
       or md5(current_place.opening_hours_text) is distinct from target.previous_text_md5
       or current_place.opening_hours_verified_at is distinct from target.previous_verified_at then
      raise exception 'La sede % ha cambiado. Repetir la revisión.', target.slug;
    end if;
    update public.places set opening_hours = target.hours,
      opening_hours_text = coalesce(target.replacement_text, current_place.opening_hours_text),
      opening_hours_verified_at = date '2026-12-08' where id = target.id;
    changed_places := array_append(changed_places, target.id);
  end loop;

  for holiday in select * from jsonb_to_recordset(${literal(holidays)})
    as r(date date, name text, municipality text, source_label text, source_url text)
    order by date, municipality
  loop
    local_id := null;
    if holiday.municipality is not null then
      select id into strict local_id from public.municipalities where slug = holiday.municipality;
    end if;
    insert into public.public_holidays (holiday_date, name, scope, municipality_id, autonomous_community, source_label, source_url)
    values (holiday.date, holiday.name, case when local_id is null then 'autonomico' else 'local' end,
      local_id, case when local_id is null then 'Andalucía' end, holiday.source_label, holiday.source_url)
    on conflict do nothing returning id into new_id;
    if new_id is not null then
      changed_holidays := array_append(changed_holidays, new_id);
    else
      select * into strict actual from public.public_holidays
      where holiday_date = holiday.date and ((scope = 'local' and municipality_id = local_id)
        or (scope = 'autonomico' and local_id is null and autonomous_community = 'Andalucía')) for update;
      if actual.name is distinct from holiday.name or actual.source_url is distinct from holiday.source_url
        or actual.source_label is distinct from holiday.source_label then
        raise exception 'Existe un festivo distinto para % (%).', holiday.date, coalesce(holiday.municipality, 'Andalucía');
      end if;
    end if;
  end loop;
  if cardinality(changed_places) + cardinality(changed_holidays) > 0 then
    insert into public.audit_log (actor_label, action_type, object_type, summary, changed_fields)
    values ('ChatGPT Work · HC-TEMPLOS-01', 'update', 'place', 'Revisión de franjas y festivos de diciembre de 2026',
      jsonb_build_object('place_ids', changed_places, 'holiday_ids', changed_holidays));
  end if;
end;
$hc$;
commit;
`
await writeFile(new URL('./carga-propuesta.sql', import.meta.url), sql)
console.log(`${places.length} sedes y ${holidays.length} festivos`)
