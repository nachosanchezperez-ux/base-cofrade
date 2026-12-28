import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { loadPublicRowsInPages } from '@/lib/supabase/public-query-batches'
import { PROGRAMME_DAYS } from '@/lib/holy-week-programme'
import { REFERENCE_DAY_OFFSET, shiftIsoDate } from '@/lib/holy-week-programme-app'
import { buildBandReadiness, buildBrotherhoodReadiness } from '@/lib/holy-week-readiness'

const PERIOD_FIELDS = 'id, brotherhood_entity_id, band_entity_id, step_entity_id, position, outing_type, is_current, year_from, year_to, date_from, date_to, public_brotherhood_name'
const DATES = PROGRAMME_DAYS.map((day) => day.date).filter(Boolean).sort()

function reader(supabase) {
  return (table, fields, label, narrow = (query) => query, order = 'id') => loadPublicRowsInPages(
    (from, to) => narrow(supabase.from(table).select(fields)).order(order).range(from, to),
    `Semáforo de Semana Santa: ${label}`
  )
}

const published = (query) => query.eq('status', 'published')

async function loadBase(read, type) {
  const [entities, municipalities, periods] = await Promise.all([
    read('entities', 'id, name, slug', 'fichas', (query) => published(query).eq('entity_type', type)),
    read('municipalities', 'id, name, province', 'municipios'),
    read('music_accompaniment_periods', PERIOD_FIELDS, 'acompañamientos', published),
  ])
  const municipalityById = new Map(municipalities.map((row) => [row.id, row]))
  return {
    entities,
    periods,
    place: (id) => ({ municipality: municipalityById.get(id)?.name || '', province: municipalityById.get(id)?.province || '' }),
  }
}

export async function getPanelBrotherhoodReadiness() {
  const read = reader(await createClient())
  const [base, rows, steps, outings, habits] = await Promise.all([
    loadBase(read, 'brotherhood'),
    read('brotherhoods', 'entity_id, municipality_id, brotherhood_types, current_procession_day, crest_path', 'Hermandades', undefined, 'entity_id'),
    read('brotherhood_steps', 'id, brotherhood_entity_id, date_to', 'pasos', published),
    // Las dos Semanas Santas que usa el Programa: la última y la próxima.
    read('outings', 'id, brotherhood_entity_id, outing_date, outing_type, departure_time, return_time, route, route_summary, confirmation_status', 'salidas', (query) => published(query)
      .or(`and(outing_date.gte.${shiftIsoDate(DATES[0], -REFERENCE_DAY_OFFSET)},outing_date.lte.${shiftIsoDate(DATES.at(-1), -REFERENCE_DAY_OFFSET)}),and(outing_date.gte.${DATES[0]},outing_date.lte.${DATES.at(-1)})`)),
    read('brotherhood_habits', 'id, brotherhood_entity_id', 'túnicas', (query) => published(query).not('image_path', 'is', null)),
  ])
  const rowById = new Map(rows.map((row) => [row.entity_id, row]))
  const brotherhoods = base.entities.flatMap((entity) => {
    const row = rowById.get(entity.id)
    if (!row?.brotherhood_types?.some((type) => String(type).toLowerCase() === 'penitencia')) return []
    return [{
      ...entity, ...base.place(row.municipality_id), processionDay: row.current_procession_day || '', crest: Boolean(row.crest_path),
      editHref: `/panel/hermandades/${entity.id}`, publicHref: `/hermandades/${entity.slug}`,
    }]
  })
  return buildBrotherhoodReadiness({ brotherhoods, steps, periods: base.periods, outings, habits })
}

export async function getPanelBandReadiness() {
  const read = reader(await createClient())
  const [base, rows, directors, channels] = await Promise.all([
    loadBase(read, 'band'),
    read('bands', 'entity_id, municipality_id, logo_path, foundation_text, website_url, instagram_url, youtube_url', 'Bandas', undefined, 'entity_id'),
    read('band_agents', 'id, band_entity_id', 'dirección', (query) => query.eq('is_current', true)),
    read('entity_social_links', 'id, entity_id', 'canales', (query) => query.eq('is_public', true)),
  ])
  const rowById = new Map(rows.map((row) => [row.entity_id, row]))
  const bands = base.entities.map((entity) => {
    const row = rowById.get(entity.id) || {}
    return {
      ...entity, ...base.place(row.municipality_id), logo: Boolean(row.logo_path), foundation: Boolean(row.foundation_text?.trim()),
      channel: Boolean(row.website_url || row.instagram_url || row.youtube_url),
      editHref: `/panel/bandas/${entity.id}`, publicHref: `/bandas/${entity.slug}`,
    }
  })
  return buildBandReadiness({ bands, periods: base.periods, directors, channels })
}
