import 'server-only'
import { BACKFILL_RELATIONS, relationTarget, matchesRelationSource } from '../sources/relation-target.js'

const RELATION_SOURCE_CONFIG = {
  brotherhood_image: { mode: 'scope' },
  brotherhood_step: { mode: 'scope' },
  image_step: { mode: 'scope' },
  image_authorship: { mode: 'scope' },
  march_author: { mode: 'scope' },
  band_agent: { mode: 'scope' },
  step_phase: { mode: 'column', column: 'step_phase_id' },
  step_personnel: { mode: 'column', column: 'step_personnel_period_id' },
  music_accompaniment_period: { mode: 'column', column: 'music_accompaniment_period_id' },
  heritage_intervention: { mode: 'column', column: 'intervention_id' },
  outing: { mode: 'column', column: 'outing_id' },
  cult: { mode: 'column', column: 'cult_id' },
  outing_series: { mode: 'column', column: 'outing_series_id' },
  band_premiere: { mode: 'column', column: 'band_premiere_id' },
  brotherhood_habit: { mode: 'column', column: 'brotherhood_habit_id' },
  entity_relation: { mode: 'column', column: 'entity_relation_id' },
  march_dedication: { mode: 'column', column: 'march_dedication_id' },
  march_recording: { mode: 'column', column: 'march_recording_id' },
}

function rows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

const PAGE_SIZE = 1000

async function fetchAllPages(buildQuery, label) {
  const allRows = []

  for (let from = 0; ; from += PAGE_SIZE) {
    const page = rows(
      await buildQuery().range(from, from + PAGE_SIZE - 1),
      label,
    )
    allRows.push(...page)
    if (page.length < PAGE_SIZE) return allRows
  }
}

// Con cientos de relaciones, un único filtro «in» supera el tamaño de URL admitido y la
// consulta falla con «Bad Request» (Relaciones › Imagen–Paso dejaba de abrirse).
const ID_BATCH_SIZE = 100

async function loadSourceLinksInBatches(supabase, config, relationKind, relationIds) {
  const links = []
  for (let offset = 0; offset < relationIds.length; offset += ID_BATCH_SIZE) {
    const batch = relationIds.slice(offset, offset + ID_BATCH_SIZE)
    const backfill = Object.hasOwn(BACKFILL_RELATIONS, relationKind) ? BACKFILL_RELATIONS[relationKind] : null
    links.push(...await fetchAllPages(
      () => config.mode === 'scope'
        ? supabase
            .from('source_links')
            .select(`id, source_id, entity_id, scope, created_at${backfill ? ', ' + backfill.column : ''}`)
            .in('scope', batch.map((id) => relationSourceScope(relationKind, id)))
            .order('created_at')
            .order('id')
        : supabase
            .from('source_links')
            .select(`id, source_id, ${config.column}, created_at`)
            .in(config.column, batch)
            .order('created_at')
            .order('id'),
      'No se pudieron cargar las Fuentes de las relaciones',
    ))
    if (backfill) links.push(...await fetchAllPages(
      () => supabase.from('source_links')
        .select(`id, source_id, entity_id, scope, created_at, ${backfill.column}`)
        .in(backfill.column, batch).order('created_at').order('id'),
      'No se pudieron cargar las Fuentes por destino explícito',
    ))
  }
  return links
}

function configFor(relationKind) {
  const config = RELATION_SOURCE_CONFIG[relationKind]
  if (!config) throw new Error('Tipo de relación no compatible con Fuentes.')
  return config
}

export function relationSourceScope(relationKind, relationId) {
  configFor(relationKind)
  return `relation:${relationKind}:${relationId}`
}

export function relationSourceConfig(relationKind) {
  return configFor(relationKind)
}

export async function loadRelationSourceSupport(supabase, relations, relationKind) {
  const config = configFor(relationKind)
  const relationIds = relations.map((relation) => relation.id).filter(Boolean)
  const [sources, sourceLinks] = await Promise.all([
    fetchAllPages(
      () => supabase
        .from('sources')
        .select('id, name, url, source_type, author_or_publisher')
        .order('name')
        .order('id'),
      'No se pudieron cargar las Fuentes',
    ),
    loadSourceLinksInBatches(supabase, config, relationKind, relationIds),
  ])

  const sourceById = new Map(sources.map((source) => [source.id, source]))
  const linksByRelationId = new Map()

  const relationById = new Map(relations.map(r => [r.id, r]))
  const seen = new Set()
  const backfill = Object.hasOwn(BACKFILL_RELATIONS, relationKind) ? BACKFILL_RELATIONS[relationKind] : null
  for (const link of sourceLinks) {
    if (seen.has(link.id)) continue
    seen.add(link.id)
    const source = sourceById.get(link.source_id)
    if (!source) continue
    const relationId = backfill ? relationTarget(link)?.id : config.mode === 'scope'
      ? String(link.scope || '').split(':').at(-1)
      : link[config.column]
    if (!relationId) continue
    if (backfill && !matchesRelationSource(link, relationKind, relationId, relationById.get(relationId)?.[backfill.left])) continue
    const list = linksByRelationId.get(relationId) || []
    list.push({ ...link, source })
    linksByRelationId.set(relationId, list)
  }

  return {
    sourceOptions: sources.map((source) => ({
      id: source.id,
      name: source.name,
      meta: [source.source_type, source.author_or_publisher, source.url].filter(Boolean).join(' · '),
    })),
    relations: relations.map((relation) => ({
      ...relation,
      sourceLinks: linksByRelationId.get(relation.id) || [],
    })),
  }
}
