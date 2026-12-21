import 'server-only'

import { unstable_cache } from 'next/cache'
import { buildPlatformUpdates, platformUpdateDateLabel, PLATFORM_UPDATES_EXTENDED_LIMIT, PLATFORM_UPDATES_LIMIT } from '@/lib/platform-updates'
import { presentMusicalRepertoireIdentity } from '@/lib/musical-repertoires/presentation'
import { getHomeDiscoveryThreads } from '@/lib/supabase/home'
import { getMusicChangesForYear } from '@/lib/supabase/music-changes'
import { createPublicClient } from '@/lib/supabase/public'

function publicRows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}

async function getRecentPublicRepertoires() {
  const supabase = createPublicClient()
  const repertoires = publicRows(await supabase
    .from('musical_repertoires')
    .select('id, slug, title, display_name, outing_id, band_entity_id, status, created_at')
    .eq('status', 'published')
    .eq('repertoire_kind', 'performed')
    .order('created_at', { ascending: false })
    .limit(PLATFORM_UPDATES_EXTENDED_LIMIT),
  'No se pudieron consultar las nuevas crucetas')
  if (!repertoires.length) return []

  const outings = publicRows(await supabase
    .from('outings')
    .select('id, title, outing_type, outing_date, year, brotherhood_entity_id')
    .in('id', unique(repertoires.map((row) => row.outing_id)))
    .eq('status', 'published'),
  'No se pudieron consultar las procesiones de las nuevas crucetas')
  const brotherhoodIds = unique(outings.map((row) => row.brotherhood_entity_id))
  const entityIds = unique([...brotherhoodIds, ...repertoires.map((row) => row.band_entity_id)])
  const [entitiesResult, profilesResult] = await Promise.all([
    supabase.from('entities').select('id, name, slug, entity_type').in('id', entityIds).eq('status', 'published'),
    brotherhoodIds.length
      ? supabase.from('brotherhoods').select('entity_id, popular_name').in('entity_id', brotherhoodIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  const entities = publicRows(entitiesResult, 'No se pudieron consultar las entidades de las nuevas crucetas')
  const profiles = publicRows(profilesResult, 'No se pudieron consultar los nombres de Hermandad de las nuevas crucetas')
  const outingById = new Map(outings.map((row) => [row.id, row]))
  const entityById = new Map(entities.map((row) => [row.id, row]))
  const profileById = new Map(profiles.map((row) => [row.entity_id, row]))

  return repertoires.flatMap((repertoire) => {
    const outing = outingById.get(repertoire.outing_id)
    const band = entityById.get(repertoire.band_entity_id)
    if (!outing || band?.entity_type !== 'band') return []
    const brotherhood = entityById.get(outing.brotherhood_entity_id)
    const identity = presentMusicalRepertoireIdentity({
      brotherhoodName: String(repertoire.display_name || '').trim() || (brotherhood
        ? profileById.get(brotherhood.id)?.popular_name || brotherhood.name
        : ''),
      outingTitle: outing.title,
      outingType: outing.outing_type,
      outingDate: outing.outing_date,
      year: outing.year || Number(String(outing.outing_date || '').slice(0, 4)) || null,
    })
    return [{
      id: repertoire.id,
      slug: repertoire.slug,
      status: repertoire.status,
      displayTitle: brotherhood || repertoire.display_name ? identity.title : repertoire.title || identity.title,
      bandName: band.name,
      bandEntityId: band.id,
      bandSlug: band.slug || '',
      brotherhoodEntityId: brotherhood?.id || '',
      brotherhoodSlug: brotherhood?.slug || '',
      outingId: outing.id,
      createdAt: repertoire.created_at,
    }]
  })
}

async function getRecentPublicIgualas() {
  const supabase = createPublicClient()
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  // Se ordena por alta, no por actualización de fotos ni por fecha de la igualá.
  const events = publicRows(await supabase.from('events')
    .select('entity_id, event_type, event_date, event_status, brotherhood_entity_id, municipality_id, start_time, time_text, location_text, created_at')
    .eq('event_category', 'crew_call').eq('event_type', 'iguala').eq('event_status', 'announced')
    .gte('event_date', today).order('created_at', { ascending: false }).limit(PLATFORM_UPDATES_EXTENDED_LIMIT * 3),
  'No se pudieron consultar las nuevas igualás')
  if (!events.length) return []
  const ids = unique(events.flatMap((row) => [row.entity_id, row.brotherhood_entity_id]))
  const brotherhoodIds = unique(events.map((row) => row.brotherhood_entity_id))
  const municipalityIds = unique(events.map((row) => row.municipality_id))
  const [entityResult, profileResult, municipalityResult] = await Promise.all([
    supabase.from('entities').select('id, name, slug, entity_type, status').in('id', ids).eq('status', 'published'),
    brotherhoodIds.length ? supabase.from('brotherhoods').select('entity_id, popular_name, municipality_id').in('entity_id', brotherhoodIds) : { data: [], error: null },
    municipalityIds.length ? supabase.from('municipalities').select('id, name, province').in('id', municipalityIds) : { data: [], error: null },
  ])
  const entities = new Map(publicRows(entityResult, 'No se pudieron consultar las entidades de las igualás').map((row) => [row.id, row]))
  const profiles = new Map(publicRows(profileResult, 'No se pudieron consultar las hermandades de las igualás').map((row) => [row.entity_id, row]))
  const municipalities = new Map(publicRows(municipalityResult, 'No se pudieron consultar los municipios de las igualás').map((row) => [row.id, row]))
  return events.flatMap((event) => {
    const entity = entities.get(event.entity_id)
    const brotherhood = entities.get(event.brotherhood_entity_id)
    const profile = profiles.get(event.brotherhood_entity_id)
    const municipality = municipalities.get(event.municipality_id)
    if (!entity?.slug || !brotherhood?.slug || brotherhood.entity_type !== 'brotherhood' || municipality?.province !== 'Sevilla') return []
    return [{
      id: entity.id, slug: entity.slug, title: entity.name, status: entity.status,
      eventType: event.event_type, eventStatus: event.event_status, eventDate: event.event_date,
      startTime: event.start_time, timeText: event.time_text, location: event.location_text,
      createdAt: event.created_at, municipality: municipality.name,
      brotherhoodEntityId: brotherhood.id, brotherhoodSlug: brotherhood.slug,
      brotherhoodName: profile?.popular_name || brotherhood.name,
    }]
  })
}

async function loadPublicPlatformUpdates() {
  // All sources are public reads. Reject partial snapshots so a transient
  // failure cannot replace the last successful feed with an empty result.
  const [discoveryThreads, musicChanges, repertoires, crewCalls] = await Promise.all([
    getHomeDiscoveryThreads(24, { throwOnError: true }),
    getMusicChangesForYear(2027, { throwOnError: true }),
    getRecentPublicRepertoires(),
    getRecentPublicIgualas(),
  ])
  return buildPlatformUpdates({ discoveryThreads, musicChanges, repertoires, crewCalls, limit: PLATFORM_UPDATES_EXTENDED_LIMIT })
}

const getCachedPublicPlatformUpdates = unstable_cache(
  loadPublicPlatformUpdates,
  // v5 (14/12/2026, Mi Hilo): cambios musicales con su marca de seguimiento.
  // v6 (15/12/2026): 40 avisos en caché; la campana y la portada siguen leyendo 10.
  ['hilo-cofrade-platform-updates-v6-mi-hilo-40'],
  { revalidate: 60, tags: ['public-platform-updates'] },
)

export async function getPublicPlatformUpdates(limit = PLATFORM_UPDATES_LIMIT) {
  const target = Math.min(PLATFORM_UPDATES_EXTENDED_LIMIT, Math.max(0, Number(limit) || 0))
  if (!target) return []
  const now = new Date()
  return (await getCachedPublicPlatformUpdates()).slice(0, target).map((update) => ({
    ...update,
    dateLabel: platformUpdateDateLabel(update.dateTime, now),
  }))
}
