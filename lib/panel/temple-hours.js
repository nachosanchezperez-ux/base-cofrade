import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { readOpeningHours } from '@/lib/temple-hours'

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
// La migración HC-TEMPLOS-01 puede no estar aplicada todavía.
const MISSING_SCHEMA_CODES = new Set(['42703', '42P01', 'PGRST204', 'PGRST205'])

function missingSchema(error) {
  return Boolean(error && MISSING_SCHEMA_CODES.has(error.code))
}

async function holidayCoverage(supabase) {
  const { data, error } = await supabase
    .from('public_holidays')
    .select('holiday_date, scope, autonomous_community, municipality_id')
    .gte('holiday_date', `${new Date().getUTCFullYear()}-01-01`)
  if (error) return missingSchema(error) ? null : []
  return data || []
}

function yearsByScope(rows) {
  const regional = new Map()
  const local = new Map()
  for (const row of rows || []) {
    const year = Number(String(row.holiday_date).slice(0, 4))
    const map = row.scope === 'local' ? local : regional
    const key = row.scope === 'local' ? row.municipality_id : row.autonomous_community
    if (!map.has(key)) map.set(key, new Set())
    map.get(key).add(year)
  }
  return { regional, local }
}

/** Ficha de horario de un templo para el Panel. */
export async function loadTempleHoursRecord(placeId) {
  if (!UUID_PATTERN.test(String(placeId || ''))) return null
  const supabase = await createClient()

  const [placeResult, hoursResult, brotherhoodsResult, holidayRows] = await Promise.all([
    supabase
      .from('places')
      .select('id, name, slug, municipality_id, opening_hours_text, opening_hours_verified_at')
      .eq('id', placeId)
      .maybeSingle(),
    supabase.from('places').select('opening_hours').eq('id', placeId).maybeSingle(),
    supabase.from('brotherhoods').select('entity_id, popular_name').eq('canonical_see_place_id', placeId),
    holidayCoverage(supabase),
  ])
  if (placeResult.error) throw new Error(`No se pudo cargar el templo: ${placeResult.error.message}`)
  if (!placeResult.data) return null
  if (hoursResult.error && !missingSchema(hoursResult.error)) {
    throw new Error(`No se pudo cargar el horario: ${hoursResult.error.message}`)
  }
  if (brotherhoodsResult.error) throw new Error(`No se pudieron cargar las Hermandades: ${brotherhoodsResult.error.message}`)

  const place = placeResult.data
  const ids = (brotherhoodsResult.data || []).map((item) => item.entity_id)
  const [entitiesResult, municipalityResult] = await Promise.all([
    ids.length ? supabase.from('entities').select('id, name, slug').in('id', ids) : Promise.resolve({ data: [] }),
    place.municipality_id
      ? supabase.from('municipalities').select('id, name, autonomous_community').eq('id', place.municipality_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const nameById = new Map((brotherhoodsResult.data || []).map((item) => [item.entity_id, item.popular_name]))
  const municipality = municipalityResult.data || null
  const coverage = holidayRows ? yearsByScope(holidayRows) : null

  return {
    schemaReady: !hoursResult.error && holidayRows !== null,
    place: {
      ...place,
      municipality,
      opening_hours: readOpeningHours(hoursResult.data?.opening_hours) || hoursResult.data?.opening_hours || null,
    },
    brotherhoods: (entitiesResult.data || [])
      .map((entity) => ({ id: entity.id, slug: entity.slug, name: nameById.get(entity.id) || entity.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    holidayYears: coverage
      ? {
          regional: [...(coverage.regional.get(municipality?.autonomous_community) || [])].sort(),
          local: [...(coverage.local.get(place.municipality_id) || [])].sort(),
          municipality: municipality?.name || '',
        }
      : null,
  }
}

/** Templos con Hermandad o con horario, para el índice del Panel. */
export async function loadTempleHoursIndex() {
  const supabase = await createClient()
  const [placesResult, hoursResult, brotherhoodsResult, municipalitiesResult] = await Promise.all([
    supabase.from('places').select('id, name, municipality_id, opening_hours_text, opening_hours_verified_at').order('name').range(0, 4999),
    supabase.from('places').select('id, opening_hours').not('opening_hours', 'is', null).range(0, 4999),
    supabase.from('brotherhoods').select('canonical_see_place_id').not('canonical_see_place_id', 'is', null).range(0, 4999),
    supabase.from('municipalities').select('id, name').range(0, 4999),
  ])
  if (placesResult.error) throw new Error(`No se pudieron cargar los templos: ${placesResult.error.message}`)
  if (brotherhoodsResult.error) throw new Error(`No se pudieron cargar las sedes: ${brotherhoodsResult.error.message}`)
  if (hoursResult.error && !missingSchema(hoursResult.error)) throw new Error(`No se pudieron cargar los horarios: ${hoursResult.error.message}`)

  const seatCount = new Map()
  for (const row of brotherhoodsResult.data || []) seatCount.set(row.canonical_see_place_id, (seatCount.get(row.canonical_see_place_id) || 0) + 1)
  const structured = new Map((hoursResult.data || []).map((row) => [row.id, readOpeningHours(row.opening_hours)]))
  const municipalityName = new Map((municipalitiesResult.data || []).map((row) => [row.id, row.name]))

  const temples = (placesResult.data || [])
    .filter((place) => seatCount.has(place.id) || place.opening_hours_text || structured.has(place.id))
    .map((place) => ({
      id: place.id,
      name: place.name,
      municipality: municipalityName.get(place.municipality_id) || '',
      brotherhoods: seatCount.get(place.id) || 0,
      verifiedAt: place.opening_hours_verified_at || '',
      hasText: Boolean(place.opening_hours_text),
      slots: structured.get(place.id)?.slots?.length || 0,
    }))

  return { schemaReady: !hoursResult.error, temples }
}
