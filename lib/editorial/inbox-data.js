import 'server-only'

// HC-EDITORIAL-INBOX-01 · Lecturas y escrituras de la Bandeja editorial.
//
// Fuentes de verdad (sin tablas nuevas):
//   · propuestas  → bulk_import_items de los lotes abiertos (staging / ready)
//   · decisiones  → bulk_imports.metadata.editorial.decisions
//   · historial   → audit_log (object_type = 'editorial_proposal')
//   · publicación → un lote del importador gobernado con las aprobadas
//                   (metadata.editorial_origin_import_id), que se aplica en Importar
// El certificador editorial y el preflight del importador se reutilizan tal cual.

import { createHash } from 'node:crypto'
import { selectAllRows, selectRowsByIds } from '@/lib/supabase/query-all'
import { madridToday } from '@/lib/integrity/model'
import { certifyStructuredPlan } from '@/lib/ingest/structured/certify'
import { loadCertifierBaseSnapshotForIds } from '@/lib/panel/structured-ingestion'
import { CERTIFIER_TABLES } from '@/lib/integrity/certifier/tables'
import { preflightBulkImportBatch } from '@/lib/panel/bulk-import-preflight'
import { validateBulkImportRecord } from '@/lib/panel/bulk-import-config'
import { kindsForRecords, revalidationPlan, KINDS, sectionsOf, SECTIONS } from '@/lib/publication/propagation-matrix'
import { publicEntityHref, panelEntityHref } from '@/lib/editorial-freshness'
import {
  AUDIT_OBJECT_TYPE,
  OPEN_BATCH_STATUSES,
  blockingConflicts,
  buildPublicationPlan,
  diffRows,
  duplicateAccompaniments,
  editableColumns,
  editorialMetaOf,
  effectiveRecord,
  groupBatchProposals,
  isEditorialPublicationBatch,
  isUuid,
  ownIdOf,
  primaryColumnOf,
  proposalState,
  sameAsExisting,
  stableStringify,
  structuralConflicts,
  summarizeProposals,
  withEditorialMeta,
} from './inbox-model.js'
import { columnLabel, kindLabel } from './inbox-labels.js'

const BATCH_COLUMNS = 'id, label, source_name, status, created_at, updated_at, metadata, expected_items, staged_items, valid_items, invalid_items, applied_items, failed_items'
const ITEM_COLUMNS = 'id, import_id, position, table_name, operation, record, status, validation_errors, error_text, result'

// Columnas que apuntan a una ficha (entities.id).
const ENTITY_COLUMNS = [
  'brotherhood_entity_id', 'band_entity_id', 'step_entity_id', 'entity_id', 'march_entity_id', 'agent_entity_id',
  'target_entity_id', 'parent_entity_id', 'premiered_by_band_entity_id', 'event_entity_id', 'image_entity_id',
]

// Tablas que el certificador editorial sabe leer como propuesta.
const CERTIFIABLE = new Set(['music_accompaniment_periods', 'outings', 'events', 'cults'])

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

function rowsOf(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

// ── Lecturas ────────────────────────────────────────────────────────────────

export async function loadOpenBatches(supabase) {
  const rows = rowsOf(
    await supabase.from('bulk_imports').select(BATCH_COLUMNS).in('status', OPEN_BATCH_STATUSES).order('created_at', { ascending: false }).limit(300),
    'No se pudieron leer los lotes pendientes',
  )
  return rows.filter((batch) => !isEditorialPublicationBatch(batch) && !batch.metadata?.editorial?.excluded)
}

export async function loadPublicationBatches(supabase, originIds = []) {
  if (!originIds.length) return { batches: [], items: [] }
  const batches = rowsOf(
    await selectRowsByIds(originIds, (ids) => supabase.from('bulk_imports').select('id, label, status, created_at, metadata').in('metadata->>editorial_origin_import_id', ids)),
    'No se pudieron leer los lotes de publicación',
  ).filter((batch) => batch.status !== 'cancelled')
  if (!batches.length) return { batches, items: [] }
  const items = rowsOf(
    await selectAllRows(() => supabase.from('bulk_import_items').select('id, import_id, position, status').in('import_id', batches.map((batch) => batch.id))),
    'No se pudo leer el estado de los lotes de publicación',
  )
  return { batches, items }
}

export async function loadBatchItems(supabase, importIds = []) {
  if (!importIds.length) return []
  const rows = rowsOf(
    await selectAllRows(() => supabase.from('bulk_import_items').select(ITEM_COLUMNS).in('import_id', importIds)),
    'No se pudieron leer las propuestas',
  )
  return rows.sort((a, b) => (a.import_id === b.import_id ? a.position - b.position : String(a.import_id).localeCompare(String(b.import_id))))
}

// Filas actuales de la base para cada fila propuesta (por su clave).
export async function loadExistingRows(supabase, items = []) {
  const wanted = new Map()
  for (const item of items) {
    const table = item.record?.table || item.table_name
    const data = item.record?.data
    if (!table || !data || table === 'sources' || table === 'source_links') continue
    const column = primaryColumnOf(table, data)
    const id = ownIdOf(table, data)
    if (!column || !isUuid(id)) continue
    const entry = wanted.get(table) || { column, ids: new Set() }
    entry.ids.add(id)
    wanted.set(table, entry)
  }
  const existing = new Map()
  await Promise.all([...wanted.entries()].map(async ([table, { column, ids }]) => {
    const rows = rowsOf(
      await selectRowsByIds([...ids], (batch) => supabase.from(table).select('*').in(column, batch)),
      `No se pudo leer el estado actual de ${table}`,
    )
    for (const row of rows) existing.set(`${table}:${row[column]}`, row)
  }))
  return existing
}

async function loadLookups(supabase, proposals, existing) {
  const entityIds = new Set()
  const outingIds = new Set()
  const releaseIds = new Set()
  const periodIds = new Set()
  const brotherhoodIds = new Set()
  const plannedEntities = new Map()

  for (const proposal of proposals) {
    for (const row of proposal.rows) {
      const current = row.ownId ? existing.get(`${row.table}:${row.ownId}`) : null
      const merged = { ...(current || {}), ...row.data }
      if (row.table === 'entities' && row.ownId) plannedEntities.set(row.ownId, { id: row.ownId, ...row.data, planned: true })
      for (const column of ENTITY_COLUMNS) if (isUuid(merged[column])) entityIds.add(merged[column])
      if (isUuid(merged.brotherhood_entity_id)) brotherhoodIds.add(merged.brotherhood_entity_id)
      if (isUuid(merged.outing_id)) outingIds.add(merged.outing_id)
      if (isUuid(merged.release_id)) releaseIds.add(merged.release_id)
      if (isUuid(merged.music_accompaniment_period_id)) periodIds.add(merged.music_accompaniment_period_id)
    }
  }

  const sourceIds = [...new Set(proposals.flatMap((proposal) => proposal.externalSourceIds || []))]
  const [outingRows, releaseRows, linkedRows, sourceRows] = await Promise.all([
    outingIds.size ? selectRowsByIds([...outingIds], (ids) => supabase.from('outings').select('id, title, outing_date, year, brotherhood_entity_id, municipality_id').in('id', ids)) : { data: [], error: null },
    releaseIds.size ? selectRowsByIds([...releaseIds], (ids) => supabase.from('band_releases').select('id, title, band_entity_id, release_year').in('id', ids)) : { data: [], error: null },
    // Acompañamientos ya existentes a los que el lote solo añade Fuentes.
    periodIds.size ? selectRowsByIds([...periodIds], (ids) => supabase.from('music_accompaniment_periods').select('id, brotherhood_entity_id, band_entity_id, step_entity_id, position, outing_type, year_from, year_to, date_from_text, public_band_name, public_brotherhood_name, public_step_name, status').in('id', ids)) : { data: [], error: null },
    // Fuentes que ya existen en la base y que el lote enlaza por su id.
    sourceIds.length ? selectRowsByIds(sourceIds, (ids) => supabase.from('sources').select('id, name, url, author_or_publisher').in('id', ids)) : { data: [], error: null },
  ])
  const sources = new Map(rowsOf(sourceRows, 'Fuentes enlazadas').map((row) => [row.id, row]))
  const outings = new Map(rowsOf(outingRows, 'Salidas').map((row) => [row.id, row]))
  const releases = new Map(rowsOf(releaseRows, 'Discos').map((row) => [row.id, row]))
  for (const outing of outings.values()) if (isUuid(outing.brotherhood_entity_id)) { entityIds.add(outing.brotherhood_entity_id); brotherhoodIds.add(outing.brotherhood_entity_id) }
  for (const release of releases.values()) if (isUuid(release.band_entity_id)) entityIds.add(release.band_entity_id)
  const linkedPeriods = new Map(rowsOf(linkedRows, 'Acompañamientos documentados').map((row) => [row.id, row]))
  for (const period of linkedPeriods.values()) {
    for (const column of ['brotherhood_entity_id', 'band_entity_id', 'step_entity_id']) if (isUuid(period[column])) entityIds.add(period[column])
    if (isUuid(period.brotherhood_entity_id)) brotherhoodIds.add(period.brotherhood_entity_id)
  }

  // Acompañamientos de esas Hermandades: los vigentes dicen quién acompaña hoy;
  // todos sirven para avisar de un alta que repetiría uno ya documentado.
  const allPeriodRows = brotherhoodIds.size
    ? rowsOf(await selectRowsByIds([...brotherhoodIds], (ids) => supabase
      .from('music_accompaniment_periods')
      .select('id, brotherhood_entity_id, band_entity_id, step_entity_id, position, outing_type, year_from, year_to, is_current, status, public_band_name')
      .in('brotherhood_entity_id', ids)), 'Acompañamientos documentados')
    : []
  const periodRows = allPeriodRows.filter((period) => period.is_current === true)
  for (const period of allPeriodRows) if (isUuid(period.band_entity_id)) entityIds.add(period.band_entity_id)

  const entityRows = entityIds.size
    ? rowsOf(await selectRowsByIds([...entityIds], (ids) => supabase.from('entities').select('id, name, entity_type, slug, status').in('id', ids)), 'Fichas')
    : []
  const entities = new Map(entityRows.map((row) => [row.id, row]))
  for (const [id, planned] of plannedEntities) if (!entities.has(id)) entities.set(id, planned)

  const typed = (type) => [...entities.values()].filter((entity) => entity.entity_type === type).map((entity) => entity.id)
  const [brotherhoodRows, bandRows, municipalityRows] = await Promise.all([
    typed('brotherhood').length ? selectRowsByIds(typed('brotherhood'), (ids) => supabase.from('brotherhoods').select('entity_id, municipality_id').in('entity_id', ids)) : { data: [], error: null },
    typed('band').length ? selectRowsByIds(typed('band'), (ids) => supabase.from('bands').select('entity_id, municipality_id').in('entity_id', ids)) : { data: [], error: null },
    selectAllRows(() => supabase.from('municipalities').select('id, name')),
  ])
  const municipalityOf = new Map([
    ...rowsOf(brotherhoodRows, 'Hermandades').map((row) => [row.entity_id, row.municipality_id]),
    ...rowsOf(bandRows, 'Bandas').map((row) => [row.entity_id, row.municipality_id]),
  ])
  // Bandas nuevas del propio lote: su localidad viene en la fila propuesta.
  for (const proposal of proposals) for (const row of proposal.rows) {
    if (['bands', 'brotherhoods'].includes(row.table) && row.data.municipality_id && !municipalityOf.get(row.ownId)) municipalityOf.set(row.ownId, row.data.municipality_id)
  }
  const municipalities = new Map(rowsOf(municipalityRows, 'Localidades').map((row) => [row.id, row]))

  const currentPeriods = new Map()
  for (const period of periodRows) {
    const list = currentPeriods.get(period.brotherhood_entity_id) || []
    list.push(period)
    currentPeriods.set(period.brotherhood_entity_id, list)
  }
  const periodsByBrotherhood = new Map()
  for (const period of allPeriodRows) {
    const list = periodsByBrotherhood.get(period.brotherhood_entity_id) || []
    list.push(period)
    periodsByBrotherhood.set(period.brotherhood_entity_id, list)
  }
  return { entities, outings, releases, linkedPeriods, sources, municipalityOf, municipalities, currentPeriods, periodsByBrotherhood }
}

// Altas que repetirían un acompañamiento ya documentado (aviso, no bloqueo).
function duplicateConflicts(proposal, existing, lookups) {
  const conflicts = []
  const seen = new Set()
  for (const row of proposal.rows) {
    if (row.table !== 'music_accompaniment_periods') continue
    if (row.ownId && existing.has(`${row.table}:${row.ownId}`)) continue
    for (const period of duplicateAccompaniments(row, lookups.periodsByBrotherhood.get(row.data.brotherhood_entity_id) || [])) {
      if (seen.has(period.id)) continue
      seen.add(period.id)
      const band = period.public_band_name || entityName(lookups, period.band_entity_id, 'Banda')
      const where = [period.position, years(period)].filter(Boolean).join(' · ')
      conflicts.push({
        level: 'warn',
        code: 'duplicate',
        message: `Ya está documentado: ${band}${where ? ` (${where})` : ''}${period.status !== 'published' ? ', en borrador' : ''}. Aprobarlo lo duplicaría; si solo aporta una Fuente, añádela al existente.`,
        related: [period.id],
      })
    }
  }
  return conflicts
}

// ── Presentación de una propuesta ──────────────────────────────────────────

function years(data) {
  if (data.year_from && data.year_to && data.year_to !== data.year_from) return `${data.year_from}–${data.year_to}`
  if (data.year_from && data.year_to) return String(data.year_from)
  if (data.year_from) return `desde ${data.year_from}`
  if (data.date_from_text) return data.date_from_text
  return ''
}

export function formatValue(column, value, lookups) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (isUuid(value)) {
    const entity = lookups.entities.get(value)
    if (entity) return entity.name + (entity.planned ? ' (nueva)' : '')
    const outing = lookups.outings.get(value)
    if (outing) return [outing.title, outing.year].filter(Boolean).join(' · ')
    const release = lookups.releases.get(value)
    if (release) return `«${release.title}»`
    if (column === 'municipality_id') return lookups.municipalities.get(value)?.name || 'Localidad'
    return `registro ${value.slice(0, 8)}`
  }
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function entityName(lookups, id, fallback = '') {
  const entity = lookups.entities.get(id)
  return entity?.name || fallback || (id ? 'Ficha sin nombre' : '')
}

function titleOf(proposal, data, lookups) {
  const name = (id, fallback) => entityName(lookups, id, fallback)
  switch (proposal.table) {
    case 'music_accompaniment_periods':
      return {
        title: `${data.public_band_name || name(data.band_entity_id, 'Banda')} · ${data.public_brotherhood_name || name(data.brotherhood_entity_id, 'Hermandad')}`,
        subtitle: [data.public_step_name || (data.step_entity_id ? name(data.step_entity_id) : ''), data.position, data.outing_type, years(data)].filter(Boolean).join(' · '),
      }
    case 'outing_music_positions': {
      const outing = lookups.outings.get(data.outing_id)
      const bands = proposal.rows.filter((row) => row.table === 'outing_music_assignments').map((row) => name(row.data.band_entity_id))
      return { title: `${data.position_label || 'Puesto musical'} · ${outing?.title || 'salida'}`, subtitle: [bands.join(', '), outing?.year].filter(Boolean).join(' · ') }
    }
    case 'outing_music_assignments':
      return { title: `${name(data.band_entity_id, 'Banda')} en una salida`, subtitle: `${proposal.rows.length} puesto${proposal.rows.length === 1 ? '' : 's'}` }
    case 'band_release_tracks':
    case 'band_release_sources': {
      const releaseId = data.release_id || proposal.rows.map((row) => row.data.release_id).find(Boolean)
      const release = lookups.releases.get(releaseId)
      const tables = new Set(proposal.rows.map((row) => row.table))
      const label = tables.has('band_release_tracks') && tables.has('band_release_sources') ? 'Pistas y fuentes' : tables.has('band_release_tracks') ? 'Pistas' : 'Fuentes'
      return { title: `${label} de ${release ? `«${release.title}»` : 'un disco'}`, subtitle: [release ? name(release.band_entity_id) : '', `${proposal.rows.length} fila${proposal.rows.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ') }
    }
    case 'band_releases':
      return { title: `«${data.title || 'Disco'}»`, subtitle: [name(data.band_entity_id), data.release_year].filter(Boolean).join(' · ') }
    case 'band_premieres':
      return { title: `Estreno de ${name(data.march_entity_id, 'una marcha')}`, subtitle: name(data.band_entity_id) }
    case 'band_names':
      return { title: `«${data.name}»`, subtitle: `Nombre de ${name(data.band_entity_id)}` }
    case 'band_agents':
      return { title: `${name(data.agent_entity_id, 'Persona')} · ${data.role_name || 'Banda'}`, subtitle: name(data.band_entity_id) }
    case 'march_authors':
      return { title: `${name(data.agent_entity_id, 'Autor')} · ${name(data.march_entity_id, 'marcha')}`, subtitle: data.author_role || '' }
    case 'heritage_interventions':
      return { title: `${data.intervention_type || 'Intervención'} · ${name(data.target_entity_id, 'bien')}`, subtitle: [name(data.agent_entity_id), data.date_from_text].filter(Boolean).join(' · ') }
    case 'source_links': {
      const links = proposal.rows.filter((row) => row.table === 'source_links').length
      const count = `${links} fuente${links === 1 ? '' : 's'} nueva${links === 1 ? '' : 's'}`
      const period = lookups.linkedPeriods.get(data.music_accompaniment_period_id)
      if (period) {
        return {
          title: `Fuentes · ${period.public_band_name || name(period.band_entity_id, 'Banda')} · ${period.public_brotherhood_name || name(period.brotherhood_entity_id, 'Hermandad')}`,
          subtitle: [period.public_step_name || (period.step_entity_id ? name(period.step_entity_id) : ''), period.position, period.outing_type, years(period), count, data.scope].filter(Boolean).join(' · '),
        }
      }
      const target = Object.entries(data).find(([column, value]) => !['id', 'source_id'].includes(column) && isUuid(value))?.[1]
      return { title: `Fuentes · ${formatValue('', target, lookups)}`, subtitle: [count, data.scope].filter(Boolean).join(' · ') }
    }
    default: {
      const id = data.entity_id || proposal.mainId
      const label = data.name || data.title || name(id, '')
      const changed = proposal.operation === 'update' ? Object.keys(data).filter((column) => !['id', 'entity_id'].includes(column)).map(columnLabel).join(', ') : ''
      return { title: label || kindLabel(proposal.table), subtitle: changed ? `Cambia: ${changed}` : '' }
    }
  }
}

function affectedEntities(proposal, existing, lookups) {
  const ids = []
  for (const row of proposal.rows) {
    const current = row.ownId ? existing.get(`${row.table}:${row.ownId}`) : null
    const merged = { ...(current || {}), ...row.data }
    for (const column of ENTITY_COLUMNS) if (isUuid(merged[column]) && !ids.includes(merged[column])) ids.push(merged[column])
    const period = lookups.linkedPeriods.get(merged.music_accompaniment_period_id)
    if (period) for (const column of ['brotherhood_entity_id', 'band_entity_id', 'step_entity_id']) if (isUuid(period[column]) && !ids.includes(period[column])) ids.push(period[column])
    if (row.table === 'outing_music_positions') {
      const outing = lookups.outings.get(merged.outing_id)
      if (outing?.brotherhood_entity_id && !ids.includes(outing.brotherhood_entity_id)) ids.push(outing.brotherhood_entity_id)
    }
  }
  return ids.slice(0, 8).map((id) => {
    const entity = lookups.entities.get(id) || { id, name: 'Ficha', entity_type: '' }
    return {
      id,
      name: entity.name,
      type: entity.entity_type,
      planned: Boolean(entity.planned),
      publicHref: entity.status === 'published' ? publicEntityHref(entity) : '',
      panelHref: entity.planned ? '' : panelEntityHref({ ...entity, id }),
    }
  })
}

function brotherhoodOf(proposal, data, affected, lookups) {
  const outing = lookups.outings.get(data.outing_id)
  const id = [data.brotherhood_entity_id, outing?.brotherhood_entity_id, ...affected.filter((entity) => entity.type === 'brotherhood').map((entity) => entity.id)].find((value) => isUuid(value) && lookups.entities.get(value)?.entity_type === 'brotherhood')
  return id ? { id, name: lookups.entities.get(id).name } : null
}

function municipalityOf(proposal, data, brotherhood, affected, lookups) {
  const outing = lookups.outings.get(data.outing_id)
  const candidates = [
    brotherhood ? lookups.municipalityOf.get(brotherhood.id) : null,
    outing?.municipality_id,
    data.municipality_id,
    ...affected.map((entity) => lookups.municipalityOf.get(entity.id)),
  ]
  const id = candidates.find((value) => value && lookups.municipalities.has(value))
  return id ? { id, name: lookups.municipalities.get(id).name } : null
}

function currentSituation(proposal, data, lookups) {
  if (proposal.table !== 'music_accompaniment_periods' || !isUuid(data.brotherhood_entity_id)) return []
  const periods = (lookups.currentPeriods.get(data.brotherhood_entity_id) || [])
    .filter((period) => period.id !== proposal.mainId)
    .filter((period) => !data.step_entity_id || !period.step_entity_id || period.step_entity_id === data.step_entity_id)
  return periods.slice(0, 4).map((period) => {
    const band = period.public_band_name || entityName(lookups, period.band_entity_id, 'Banda')
    const where = [period.position, period.outing_type].filter(Boolean).join(' · ')
    return `${band}${where ? ` (${where})` : ''}${period.year_from ? ` · desde ${period.year_from}` : ''}${period.status !== 'published' ? ' · borrador' : ''}`
  })
}

function rowChanges(proposal, existing, lookups) {
  // Cambios de las filas secundarias (pistas, puestos…), en una línea cada uno.
  const lines = []
  for (const row of proposal.rows) {
    if (row.position === proposal.mainPosition || ['sources', 'source_links', 'entities'].includes(row.table)) continue
    const current = row.ownId ? existing.get(`${row.table}:${row.ownId}`) : null
    const changes = diffRows(current, row.data)
    if (!current) {
      lines.push(`Nuevo · ${kindLabel(row.table)}: ${changes.filter((change) => !change.column.endsWith('status')).slice(0, 3).map((change) => formatValue(change.column, change.after, lookups)).join(' · ')}`)
    } else if (changes.length) {
      lines.push(changes.map((change) => `${columnLabel(change.column)}: ${formatValue(change.column, change.before, lookups)} → ${formatValue(change.column, change.after, lookups)}`).join(' · '))
    }
    if (lines.length >= 12) break
  }
  return lines
}

function sourcesOf(proposal, items, batch, lookups) {
  const byUrl = new Map()
  for (const position of proposal.supportPositions) {
    const item = items.get(position)
    const data = item?.record?.data
    if (data?.url) byUrl.set(data.url, { name: data.name || domainOf(data.url), url: data.url, domain: domainOf(data.url), publisher: data.author_or_publisher || '' })
  }
  for (const url of proposal.sourceUrls) {
    if (![...byUrl.values()].some((source) => source.url === url || domainOf(source.url) === domainOf(url) && source.url.replace(/\/$/, '') === url.replace(/\/$/, ''))) {
      byUrl.set(url, { name: domainOf(url) || url, url, domain: domainOf(url), publisher: '', existing: true })
    }
  }
  for (const id of proposal.externalSourceIds || []) {
    const source = lookups.sources.get(id)
    if (source?.url && !byUrl.has(source.url)) byUrl.set(source.url, { name: source.name || domainOf(source.url), url: source.url, domain: domainOf(source.url), publisher: source.author_or_publisher || '', existing: true })
  }
  const list = [...byUrl.values()]
  if (!list.length && batch.source_name) list.push({ name: `Sin fuente propia · lote «${batch.source_name}»`, url: '', domain: '', publisher: '', batchOnly: true })
  return list
}

// ── Bandeja completa ───────────────────────────────────────────────────────

function itemsFingerprint(items, decisions) {
  const edits = Object.fromEntries(Object.entries(decisions || {}).filter(([, decision]) => decision?.edits).map(([key, decision]) => [key, decision.edits]))
  return sha256(stableStringify({ items: items.map((item) => [item.position, item.status, item.record]), edits })).slice(0, 32)
}

async function certifyBatch(supabase, proposals, existing, today, now) {
  const relevant = proposals.filter((proposal) => CERTIFIABLE.has(proposal.table) && proposal.mainId)
  if (!relevant.length) return {}
  const records = []
  const planned = []
  const ids = { brotherhoods: new Set(), bands: new Set(), steps: new Set() }
  relevant.forEach((proposal, index) => {
    const current = existing.get(`${proposal.table}:${proposal.mainId}`) || {}
    const data = { ...current, ...effectiveRecord(proposal.mainRecord, proposal.decision?.edits).data }
    records.push({ table: proposal.table, data })
    // Sus vínculos de Fuente del lote: el certificador los ve como ya creados.
    for (const row of proposal.rows) if (row.table === 'source_links') records.push({ table: 'source_links', data: row.data })
    planned.push({ index, rows: { main: proposal.mainId } })
    if (isUuid(data.brotherhood_entity_id)) ids.brotherhoods.add(data.brotherhood_entity_id)
    if (isUuid(data.band_entity_id)) ids.bands.add(data.band_entity_id)
    if (isUuid(data.step_entity_id)) ids.steps.add(data.step_entity_id)
  })
  const plannedIds = new Set(relevant.map((proposal) => proposal.mainId))
  const [base, links] = await Promise.all([
    loadCertifierBaseSnapshotForIds(supabase, { brotherhoods: [...ids.brotherhoods], bands: [...ids.bands], steps: [...ids.steps] }),
    // Fuentes que ya documentan los registros que se actualizan.
    selectRowsByIds([...plannedIds], (batch) => supabase.from('source_links').select(CERTIFIER_TABLES.source_links).in('music_accompaniment_period_id', batch)),
  ])
  base.source_links = rowsOf(links, 'Fuentes de los acompañamientos')
  for (const table of Object.keys(base)) {
    if (Array.isArray(base[table])) base[table] = base[table].filter((row) => !plannedIds.has(row.id))
  }
  const result = certifyStructuredPlan({ baseSnapshot: base, records, planned, today, now })
  const byKey = {}
  relevant.forEach((proposal, index) => {
    if (result.byIndex[index]?.length) byKey[proposal.key] = result.byIndex[index]
  })
  return byKey
}

/**
 * Lee y calcula la Bandeja completa.
 * @param {object} options
 *   canPersist  guarda en el lote el resumen y la certificación calculados
 *               (solo con perfil de edición; nunca toca los registros)
 *   certify     ejecuta el certificador (por defecto sí)
 */
export async function buildEditorialInbox(supabase, { now = new Date(), canPersist = false, certify = true, onlyImportId = null } = {}) {
  let batches = await loadOpenBatches(supabase)
  if (onlyImportId) batches = batches.filter((batch) => batch.id === onlyImportId)
  const batchIds = batches.map((batch) => batch.id)
  const [items, publication] = await Promise.all([loadBatchItems(supabase, batchIds), loadPublicationBatches(supabase, batchIds)])
  const existing = await loadExistingRows(supabase, items)
  const today = madridToday(now)

  // Publicación: posición de origen → estado de su fila en el lote de publicación.
  // Una posición puede llegar en dos lotes de publicación (la Fuente compartida
  // de una propuesta aplazada y luego aprobada): manda la fila ya aplicada.
  const publishedByOrigin = new Map()
  const appliedPositionsByBatch = new Map()
  const derivedItems = new Map(publication.items.map((item) => [`${item.import_id}:${item.position}`, item]))
  for (const derived of publication.batches) {
    const origin = derived.metadata?.editorial_origin_import_id
    const positions = Array.isArray(derived.metadata?.editorial_origin_positions) ? derived.metadata.editorial_origin_positions : []
    positions.forEach((originPosition, index) => {
      const item = derivedItems.get(`${derived.id}:${index}`)
      const entry = { importId: derived.id, label: derived.label, batchStatus: derived.status, itemStatus: item?.status || 'valid' }
      const key = `${origin}:${originPosition}`
      if (publishedByOrigin.get(key)?.itemStatus !== 'applied') publishedByOrigin.set(key, entry)
      if (entry.itemStatus === 'applied') {
        const applied = appliedPositionsByBatch.get(origin) || new Set()
        applied.add(Number(originPosition))
        appliedPositionsByBatch.set(origin, applied)
      }
    })
  }

  const itemsByBatch = new Map()
  for (const item of items) {
    const list = itemsByBatch.get(item.import_id) || []
    list.push(item)
    itemsByBatch.set(item.import_id, list)
  }

  const all = []
  const perBatch = []
  for (const batch of batches) {
    const batchItems = itemsByBatch.get(batch.id) || []
    const editorial = editorialMetaOf(batch)
    const proposals = groupBatchProposals(batchItems, { importId: batch.id, existing })
    for (const proposal of proposals) {
      proposal.uid = `${batch.id}:${proposal.key}`
      proposal.batchLabel = batch.label
      proposal.batchStatus = batch.status
      proposal.detectedAt = batch.created_at
      proposal.decision = editorial.decisions[proposal.key] || null
      proposal.dependsOnUids = proposal.dependsOn.map((key) => `${batch.id}:${key}`)
    }
    perBatch.push({ batch, items: batchItems, editorial, proposals, fingerprint: itemsFingerprint(batchItems, editorial.decisions) })
    all.push(...proposals)
  }

  const lookups = await loadLookups(supabase, all, existing)

  // Certificador: se reutiliza la certificación guardada si nada ha cambiado.
  const certificationByUid = new Map()
  const toPersist = []
  for (const entry of perBatch) {
    let byKey = entry.editorial.certification?.fingerprint === entry.fingerprint ? entry.editorial.certification.byKey || {} : null
    let certificationError = ''
    if (!byKey && certify) {
      try {
        byKey = await certifyBatch(supabase, entry.proposals, existing, today, now)
        entry.freshCertification = { fingerprint: entry.fingerprint, computed_at: now.toISOString(), byKey }
      } catch (error) {
        certificationError = error instanceof Error ? error.message : 'El certificador no pudo ejecutarse.'
        byKey = {}
      }
    }
    entry.certificationError = certificationError
    for (const [key, issues] of Object.entries(byKey || {})) certificationByUid.set(`${entry.batch.id}:${key}`, issues)
  }

  const decisionsByUid = new Map(all.filter((proposal) => proposal.decision).map((proposal) => [proposal.uid, proposal.decision]))
  const conflictsByUid = structuralConflicts(all, decisionsByUid)
  const itemsByUid = new Map(perBatch.map((entry) => [entry.batch.id, new Map(entry.items.map((item) => [item.position, item]))]))

  for (const proposal of all) {
    const batchItems = itemsByUid.get(proposal.importId)
    const batch = perBatch.find((entry) => entry.batch.id === proposal.importId).batch
    const effective = effectiveRecord(proposal.mainRecord, proposal.decision?.edits)
    const current = proposal.mainId ? existing.get(`${proposal.table}:${proposal.mainId}`) || null : null
    const merged = { ...(current || {}), ...effective.data }
    const { title, subtitle } = titleOf(proposal, merged, lookups)
    proposal.title = title
    proposal.subtitle = subtitle
    proposal.kindLabel = kindLabel(proposal.table)
    proposal.affected = affectedEntities(proposal, existing, lookups)
    proposal.brotherhood = brotherhoodOf(proposal, merged, proposal.affected, lookups)
    proposal.municipality = municipalityOf(proposal, merged, proposal.brotherhood, proposal.affected, lookups)
    proposal.sources = sourcesOf(proposal, batchItems, batch, lookups)
    proposal.sourceDomains = [...new Set(proposal.sources.map((source) => source.domain).filter(Boolean))]
    proposal.changes = diffRows(current, effective.data)
      // En un alta no se repiten el estado (siempre borrador) ni la propia ficha.
      .filter((change) => !(current === null && (change.column === 'status' || (change.column === proposal.mainPrimaryColumn && change.after === proposal.mainId))))
      .map((change) => ({
        column: change.column,
        label: columnLabel(change.column),
        before: current ? formatValue(change.column, change.before, lookups) : '',
        after: formatValue(change.column, change.after, lookups),
        long: String(change.after ?? '').length > 160 || String(change.before ?? '').length > 160,
        edited: Boolean(proposal.decision?.edits && Object.hasOwn(proposal.decision.edits, change.column)),
      }))
    proposal.isNew = !current
    proposal.current = currentSituation(proposal, merged, lookups)
    proposal.rowLines = rowChanges(proposal, existing, lookups)
    proposal.editable = editableColumns(proposal.mainRecord).map((entry) => ({
      ...entry,
      label: columnLabel(entry.column),
      value: proposal.decision?.edits && Object.hasOwn(proposal.decision.edits, entry.column) ? proposal.decision.edits[entry.column] : entry.original,
    }))
    proposal.rowCount = proposal.positions.length + proposal.supportPositions.length

    const conflicts = [...(conflictsByUid.get(proposal.uid) || []), ...duplicateConflicts(proposal, existing, lookups)]
    const certifier = certificationByUid.get(proposal.uid) || []
    for (const issue of certifier) {
      if (issue.priority === 'P0') conflicts.push({ level: 'block', code: 'certifier', message: `Certificador P0 · ${issue.title}` })
    }

    // ¿Ya está en la base tal y como se propone? (aplicado por otra vía)
    const alreadyThere = current && sameAsExisting(current, effective.data)
    if (current && proposal.operation === 'insert' && !alreadyThere) {
      conflicts.push({ level: 'block', code: 'exists', message: 'Ya existe en la base un registro con este identificador y otros datos. Revísalo en su editor antes de aprobar.' })
    }

    const publicationEntry = publishedByOrigin.get(`${proposal.importId}:${proposal.mainPosition}`)
    const published = Boolean(alreadyThere && proposal.operation !== 'reuse') || publicationEntry?.itemStatus === 'applied'
    proposal.publishedVia = publicationEntry?.itemStatus === 'applied' ? { importId: publicationEntry.importId, label: publicationEntry.label } : alreadyThere ? { existing: true } : null
    proposal.publicationImportId = !published && publicationEntry && ['staging', 'ready', 'processing'].includes(publicationEntry.batchStatus) ? publicationEntry.importId : null
    proposal.publicationFailed = publicationEntry?.itemStatus === 'failed'
    if (proposal.publicationFailed) conflicts.push({ level: 'warn', code: 'publication-failed', message: 'Falló al aplicarse en su lote de publicación: revisa el error en Importar.' })

    proposal.certifier = certifier
    proposal.conflicts = conflicts
    proposal.hasConflict = conflicts.some((conflict) => conflict.level === 'block' || conflict.level === 'warn')
    proposal.hasBlockingConflict = blockingConflicts(conflicts).length > 0
    proposal.state = proposalState(proposal, { decision: proposal.decision, published })
  }

  const batchSummaries = perBatch.map((entry) => {
    const summary = summarizeProposals(entry.proposals)
    const stored = entry.editorial.summary
    const summaryChanged = !stored || ['detected', 'pending', 'approved', 'postponed', 'rejected', 'published', 'conflicts'].some((key) => stored[key] !== summary[key])
    if (canPersist && (summaryChanged || entry.freshCertification)) toPersist.push({ entry, summary })
    return {
      id: entry.batch.id,
      label: entry.batch.label,
      status: entry.batch.status,
      createdAt: entry.batch.created_at,
      sourceName: entry.batch.source_name,
      summary,
      certificationError: entry.certificationError,
      origin: entry.batch.metadata?.origen || entry.batch.metadata?.task || entry.batch.metadata?.mode || '',
      publications: publication.batches.filter((derived) => derived.metadata?.editorial_origin_import_id === entry.batch.id).map((derived) => ({ id: derived.id, label: derived.label, status: derived.status, createdAt: derived.created_at, fingerprint: derived.metadata?.editorial_fingerprint || '' })),
    }
  })

  if (toPersist.length) {
    await Promise.all(toPersist.map(({ entry, summary }) => persistInboxCache(supabase, entry.batch, {
      summary: { ...summary, computed_at: now.toISOString() },
      certification: entry.freshCertification || null,
      fingerprint: entry.fingerprint,
    }).catch((error) => console.error('[Hilo Cofrade] Bandeja editorial: no se pudo guardar el resumen', error))))
  }

  return {
    generatedAt: now.toISOString(),
    proposals: all,
    batches: batchSummaries,
    summary: summarizeProposals(all),
    itemsByBatch: itemsByUid,
    appliedPositionsByBatch,
  }
}

/**
 * Recalcula y guarda el resumen de un lote de origen (contador del Panel) sin
 * esperar a que alguien abra la Bandeja: se llama al terminar de aplicar su lote
 * de publicación. No certifica ni toca decisiones ni registros.
 */
export async function refreshEditorialSummary(supabase, importId, { now = new Date() } = {}) {
  if (!isUuid(importId)) return null
  const inbox = await buildEditorialInbox(supabase, { now, canPersist: true, certify: false, onlyImportId: importId })
  return inbox.batches.find((batch) => batch.id === importId)?.summary || null
}

// Solo el resumen y la certificación; nunca las decisiones.
async function persistInboxCache(supabase, batch, { summary, certification, fingerprint }) {
  const editorial = editorialMetaOf(batch)
  const next = { ...editorial, summary }
  if (certification && certification.fingerprint === fingerprint) next.certification = certification
  const result = await supabase
    .from('bulk_imports')
    .update({ metadata: withEditorialMeta(batch, next) })
    .eq('id', batch.id)
    .eq('updated_at', batch.updated_at)
    .select('id')
  if (result.error) throw new Error(result.error.message)
}

// ── Contador del Panel ─────────────────────────────────────────────────────

export async function getEditorialPendingCount(supabase) {
  // Solo el resumen guardado de cada lote: nunca los registros ni la certificación.
  const batches = rowsOf(
    await supabase
      .from('bulk_imports')
      .select('id, status, summary:metadata->editorial->summary, origin:metadata->>editorial_origin_import_id, excluded:metadata->editorial->excluded')
      .in('status', OPEN_BATCH_STATUSES)
      .limit(300),
    'No se pudieron contar las novedades',
  ).filter((batch) => !batch.origin && !batch.excluded)
  let pending = 0
  let approximate = false
  const unseen = []
  for (const batch of batches) {
    const summary = batch.summary
    if (summary && Number.isInteger(summary.pending)) pending += summary.pending
    else unseen.push(batch.id)
  }
  if (unseen.length) {
    approximate = true
    const counts = await Promise.all(unseen.map((id) => supabase
      .from('bulk_import_items')
      .select('id', { count: 'exact', head: true })
      .eq('import_id', id)
      .not('table_name', 'in', '(sources,source_links,entities)')))
    for (const result of counts) if (!result.error) pending += result.count || 0
  }
  return { pending, approximate, batches: batches.length }
}

// ── Escrituras ─────────────────────────────────────────────────────────────

/**
 * Cambia metadata.editorial de un lote con control de concurrencia (updated_at).
 * mutate(editorial, batch) devuelve { editorial, changed } o null si no hay cambio.
 */
export async function updateEditorialMeta(supabase, importId, mutate, { attempts = 3 } = {}) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const batch = rowsOf(await supabase.from('bulk_imports').select(BATCH_COLUMNS).eq('id', importId).limit(1), 'No se pudo cargar el lote')[0]
    if (!batch) throw new Error('El lote ya no existe.')
    if (!OPEN_BATCH_STATUSES.includes(batch.status)) throw new Error('Este lote ya no está abierto: se aplicó o se canceló.')
    if (isEditorialPublicationBatch(batch)) throw new Error('Los lotes de publicación se gestionan en Importar.')
    const outcome = await mutate(editorialMetaOf(batch), batch)
    if (!outcome?.changed) return { batch, outcome, written: false }
    const now = new Date().toISOString()
    const editorial = { ...outcome.editorial, opened_at: outcome.editorial.opened_at || now, summary: null }
    const result = await supabase
      .from('bulk_imports')
      .update({ metadata: withEditorialMeta(batch, editorial), updated_at: now })
      .eq('id', importId)
      .eq('updated_at', batch.updated_at)
      .select('id, updated_at')
    if (result.error) throw new Error(`No se pudo guardar la decisión: ${result.error.message}`)
    if (result.data?.length) return { batch, outcome, written: true }
  }
  throw new Error('El lote cambió mientras guardabas. Recarga la Bandeja y vuelve a intentarlo.')
}

export function auditRowsForDecisions(proposals, changes, actor, importId) {
  const byKey = new Map(proposals.map((proposal) => [proposal.key, proposal]))
  return changes.map((change) => {
    const proposal = byKey.get(change.key)
    const verb = { approved: 'aprobada', rejected: 'rechazada', postponed: 'aplazada', pending: 'devuelta a pendientes' }[change.to] || change.to
    return {
      actor_user_id: actor.id,
      actor_label: actor.name,
      action_type: 'update',
      object_type: AUDIT_OBJECT_TYPE,
      object_id: isUuid(proposal?.mainItemId) ? proposal.mainItemId : null,
      entity_id: null,
      summary: `Bandeja editorial · ${verb}: ${proposal?.title || proposal?.kindLabel || change.key}`.slice(0, 300),
      changed_fields: { import_id: importId, proposal: change.key, from: change.from, to: change.to, note: change.note || null },
    }
  })
}

export function auditRowForEdit(proposal, change, actor, importId) {
  return {
    actor_user_id: actor.id,
    actor_label: actor.name,
    action_type: 'update',
    object_type: AUDIT_OBJECT_TYPE,
    object_id: isUuid(proposal?.mainItemId) ? proposal.mainItemId : null,
    entity_id: null,
    summary: `Bandeja editorial · editada: ${proposal?.title || change.key}`.slice(0, 300),
    changed_fields: { import_id: importId, proposal: change.key, to: 'edited', before: change.before, after: change.after },
  }
}

export async function loadProposalHistory(supabase, itemIds = []) {
  const ids = itemIds.filter(isUuid)
  if (!ids.length) return new Map()
  const rows = rowsOf(
    await selectRowsByIds(ids, (batch) => supabase
      .from('audit_log')
      .select('id, object_id, actor_label, summary, changed_fields, created_at')
      .eq('object_type', AUDIT_OBJECT_TYPE)
      .in('object_id', batch)
      .order('created_at', { ascending: false })
      .limit(500)),
    'No se pudo leer el historial',
  )
  const history = new Map()
  for (const row of rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))) {
    const list = history.get(row.object_id) || []
    if (list.length < 8) list.push(row)
    history.set(row.object_id, list)
  }
  return history
}

// ── Publicación (simulación y preparación) ─────────────────────────────────

export function validateEditedRecord(record, edits) {
  const validation = validateBulkImportRecord(effectiveRecord(record, edits))
  return validation.errors
}

/**
 * Simula la publicación de las aprobadas de un lote: arma el lote con las
 * ediciones, pasa el preflight completo del importador (solo lecturas), resume
 * qué secciones públicas se actualizarán y calcula su huella para que preparar
 * dos veces lo mismo no cree dos lotes. Nunca escribe.
 */
export async function simulatePublication(supabase, importId, { now = new Date() } = {}) {
  const inbox = await buildEditorialInbox(supabase, { now, canPersist: false, onlyImportId: importId })
  const batch = inbox.batches.find((entry) => entry.id === importId)
  if (!batch) throw new Error('El lote no está en la Bandeja (ya aplicado, cancelado o inexistente).')
  const proposals = inbox.proposals.filter((proposal) => proposal.importId === importId)
  const items = [...(inbox.itemsByBatch.get(importId)?.values() || [])]
  const plan = buildPublicationPlan(proposals, items, { appliedPositions: inbox.appliedPositionsByBatch.get(importId) || new Set() })
  const fingerprint = plan.records.length ? sha256(stableStringify(plan.records)).slice(0, 40) : ''

  let preflight = null
  if (plan.records.length) {
    const result = await preflightBulkImportBatch(supabase, plan.records)
    preflight = {
      canApply: result.canApply,
      validCount: result.validCount,
      invalidCount: result.invalidCount,
      operations: result.effectiveOperationCounts,
      errors: result.plans
        .map((entry, index) => ({ position: plan.originPositions[index], table: entry.record?.table, errors: entry.errors }))
        .filter((entry) => entry.errors.length)
        .slice(0, 40),
    }
  }

  const kinds = kindsForRecords(plan.records)
  const revalidation = revalidationPlan(kinds)
  const sections = [...new Set(kinds.flatMap((kind) => sectionsOf(kind)))].map((id) => SECTIONS[id]?.label || id)
  const proposalsByKey = new Map(proposals.map((proposal) => [proposal.key, proposal]))
  const duplicateOf = (batchSummary) => (fingerprint ? batchSummary.publications.find((publication) => publication.fingerprint === fingerprint) : null)

  return {
    importId,
    batchLabel: batch.label,
    generatedAt: now.toISOString(),
    fingerprint,
    included: plan.included.map((key) => ({ key, title: proposalsByKey.get(key)?.title || key, kindLabel: proposalsByKey.get(key)?.kindLabel || '' })),
    blocked: plan.blocked,
    records: plan.records,
    originPositions: plan.originPositions,
    alreadyApplied: plan.alreadyApplied,
    recordCount: plan.records.length,
    tables: plan.records.reduce((counts, record) => ({ ...counts, [record.table]: (counts[record.table] || 0) + 1 }), {}),
    preflight,
    kinds: kinds.map((kind) => KINDS[kind]?.label || kind),
    sections,
    revalidation: { tags: revalidation.tags, paths: revalidation.paths.map((entry) => entry.path) },
    existingPublication: duplicateOf(batch) || null,
    summary: batch.summary,
  }
}
