// HC-VIGIA-ACTIVATION-02 · Convocatorias que ya esperan revisión, vengan de donde
// vengan, para no introducir la misma dos veces:
//   · Ingesta estructurada en revisión (vigía, Work, ChatGPT, Claude o a mano);
//   · lotes preparados y sin aplicar (los de Dot entran por aquí);
//   · aportaciones abiertas de Colabora.
// Solo lecturas. No guarda ni muestra datos de contacto de quien colabora.

import { STRUCTURED_MODEL_NAME } from '../ingest/structured/contract.js'
import { buildStructuredPreview } from '../ingest/structured/plan.js'
import { selectAllRows, selectRowsByIds } from '../supabase/query-all.js'

const OPEN_CONTRIBUTIONS = ['pending', 'in_review', 'needs_info']
const ACT_TABLES = ['events', 'outings', 'cults', 'cult_occurrences']
const EVENT_KINDS = { crew_call: 'iguala', concert: 'concierto' }

// Tipo de acto de Colabora → tipo del contrato de ingesta.
function contributionKind(category, act = '') {
  if (category === 'igualas') return 'iguala'
  if (/concierto|certamen/i.test(act)) return 'concierto'
  return /rosario|procesi|salida|traslado|romer|v[ií]a crucis/i.test(act) ? 'procesion' : 'culto'
}

const dataOf = (item) => item.record?.data || item.record || {}

export function pendingActsFrom({ today, imports = [], batches = [], items = [], contributions = [], cultOwners = new Map() }) {
  const acts = []
  const add = (act) => { if (act.date && (act.end || act.date) >= today) acts.push({ bands: [], steps: [], type: '', ...act }) }

  for (const row of imports) {
    const preview = buildStructuredPreview({ parsed: { records: row.records || [] }, resolutions: row.resolutions || {}, decisions: row.decisions || {} })
    for (const item of preview.items) {
      const { record, ids } = item
      if (record.kind === 'cambio_musical') continue
      add({ kind: record.kind, brotherhood: ids.brotherhood, bands: ids.bands, steps: ids.steps, date: record.date || record.startDate, end: record.endDate, type: record.subtype || record.cultType || record.outingType, label: `Pendiente en Ingesta: ${row.source_title || item.title}`, href: `/panel/datos/ingestion/estructurada/${row.id}`, importId: row.id })
    }
  }

  const batchById = new Map(batches.map((batch) => [batch.id, batch]))
  const cults = new Map(items.filter((item) => item.table_name === 'cults').map((item) => { const data = dataOf(item); return [data.id || item.record?.id, data] }))
  for (const item of items) {
    const batch = batchById.get(item.import_id)
    if (!batch) continue
    const data = dataOf(item)
    const common = { label: `Pendiente en un lote: ${batch.label || 'sin nombre'}`, href: `/panel/datos/importar/${batch.id}`, batchId: batch.id }
    if (item.table_name === 'events' && EVENT_KINDS[data.event_category]) add({ ...common, kind: EVENT_KINDS[data.event_category], brotherhood: data.brotherhood_entity_id, date: data.event_date, type: data.event_type })
    if (item.table_name === 'outings') add({ ...common, kind: 'procesion', brotherhood: data.brotherhood_entity_id, date: data.outing_date, type: data.outing_type })
    if (item.table_name === 'cult_occurrences') {
      const cult = cults.get(data.cult_id) || cultOwners.get(data.cult_id) || {}
      add({ ...common, kind: 'culto', brotherhood: cult.brotherhood_entity_id, date: data.start_date, end: data.end_date, type: cult.cult_type })
    }
  }

  for (const row of contributions) {
    const fields = row.payload?.fields || {}
    if (!['igualas', 'cultos'].includes(row.category)) continue
    add({ kind: contributionKind(row.category, fields.act_kind), brotherhood: row.payload?.entity?.kind === 'brotherhood' ? row.payload.entity.id : row.entity_id, date: fields.date, end: fields.end_date, type: fields.crew_kind || '', label: `Pendiente en Colabora: ${row.title || 'aportación'}`, href: `/panel/aportaciones?id=${row.id}` })
  }
  return acts
}

export async function loadPendingActs(supabase, { today }) {
  const must = (result, label) => {
    if (result.error) throw new Error(`${label}: ${result.error.message}`)
    return result.data || []
  }
  const [imports, batches, contributions] = await Promise.all([
    selectAllRows(() => supabase.from('document_imports').select('id, source_title, records:analysis->records, resolutions:analysis->resolutions, decisions:application_summary->review, staged:application_summary->bulk_import_id').eq('model_name', STRUCTURED_MODEL_NAME).eq('status', 'review')),
    selectAllRows(() => supabase.from('bulk_imports').select('id, label').in('status', ['staging', 'ready'])),
    selectAllRows(() => supabase.from('contributions').select('id, title, entity_id, category, payload').in('status', OPEN_CONTRIBUTIONS)),
  ])
  const openBatches = must(batches, 'No se pudieron leer los lotes pendientes')
  const items = openBatches.length
    ? must(await selectAllRows(() => supabase.from('bulk_import_items').select('id, import_id, table_name, record').in('import_id', openBatches.map((batch) => batch.id)).in('table_name', ACT_TABLES).neq('status', 'applied')), 'No se pudieron leer los actos de los lotes')
    : []
  const cultIds = [...new Set(items.filter((item) => item.table_name === 'cult_occurrences').map((item) => dataOf(item).cult_id).filter(Boolean))]
  const cultRows = cultIds.length ? must(await selectRowsByIds(cultIds, (batch) => supabase.from('cults').select('id, cult_type, brotherhood_entity_id').in('id', batch)), 'No se pudieron leer los cultos de los lotes') : []
  return pendingActsFrom({
    today,
    // Las que ya tienen lote se cuentan una vez, en su lote.
    imports: must(imports, 'No se pudieron leer las propuestas pendientes').filter((row) => !row.staged),
    batches: openBatches,
    items,
    contributions: must(contributions, 'No se pudieron leer las aportaciones pendientes'),
    cultOwners: new Map(cultRows.map((row) => [row.id, row])),
  })
}
