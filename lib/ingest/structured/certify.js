// HC-INGEST-01A · Certificación previa de una incorporación estructurada.
//
// Antes de generar el lote, se pregunta al certificador editorial
// (HC-AUTO-CORE-01A, lib/integrity/certifier) qué diría si los registros
// propuestos ya estuvieran publicados. Se reutiliza runCertifier tal cual sobre
// una instantánea virtual: las filas reales relacionadas (cargadas por el
// servidor) más las filas del lote, marcadas como publicadas y recién creadas.
// Solo se devuelven las incidencias que afectan a lo propuesto. Nunca escribe.

import { runCertifier } from '../../integrity/certifier/index.js'

// Tablas del lote que el certificador sabe leer, con su clave.
const SNAPSHOT_TABLES = {
  entities: 'id',
  events: 'entity_id',
  outings: 'id',
  outing_entities: 'id',
  music_accompaniment_periods: 'id',
  cults: 'id',
  crew_event_steps: 'id',
  crew_event_agents: 'id',
  source_links: null,
}

const PUBLISHED_STATUS_TABLES = new Set(['entities', 'outings', 'music_accompaniment_periods', 'cults', 'crew_event_steps', 'crew_event_agents'])

function plannedRows(records, now) {
  const rows = {}
  const occurrenceStart = new Map()
  for (const record of records) {
    if (record.table === 'cult_occurrences') {
      const current = occurrenceStart.get(record.data.cult_id)
      if (!current || record.data.start_date < current) occurrenceStart.set(record.data.cult_id, record.data.start_date)
    }
  }
  for (const record of records) {
    if (!(record.table in SNAPSHOT_TABLES)) continue
    const data = { ...record.data, created_at: now, updated_at: now }
    if (PUBLISHED_STATUS_TABLES.has(record.table)) data.status = 'published'
    if (record.table === 'source_links') data.source_id = 'planned-source'
    if (record.table === 'cults') data.cult_date = occurrenceStart.get(data.id) || data.cult_date || null
    ;(rows[record.table] ||= []).push(data)
  }
  // Una edición nueva de un culto existente también cuenta como cambio de ese culto.
  return { rows, occurrenceStart }
}

/**
 * @param {object} input
 * @param {object} input.baseSnapshot  filas reales relacionadas (columnas de CERTIFIER_TABLES)
 * @param {Array}  input.records       registros del lote (buildStructuredBulkRecords)
 * @param {Array}  input.planned       correspondencia registro → ids creados
 * @param {string} input.today         AAAA-MM-DD (Madrid)
 */
export function certifyStructuredPlan({ baseSnapshot = {}, records = [], planned = [], today, now = new Date() }) {
  const nowIso = now.toISOString()
  const since = new Date(now.getTime() - 1000).toISOString()
  const { rows, occurrenceStart } = plannedRows(records, nowIso)

  const snapshot = { mode: 'full', preservedPaths: [], preservedRedirects: [] }
  const tables = new Set([...Object.keys(baseSnapshot), ...Object.keys(rows)])
  for (const table of tables) {
    if (!Array.isArray(baseSnapshot[table]) && !rows[table]) continue
    snapshot[table] = [...(baseSnapshot[table] || []), ...(rows[table] || [])]
  }
  // Edición nueva de un culto ya existente: el certificador la ve en su culto.
  for (const cult of snapshot.cults || []) {
    if (!occurrenceStart.has(cult.id)) continue
    if (!rows.cults?.some((row) => row.id === cult.id)) {
      cult.cult_date = occurrenceStart.get(cult.id)
      cult.updated_at = nowIso
    }
  }

  const indexById = new Map()
  for (const entry of planned) {
    for (const value of Object.values(entry.rows || {})) {
      if (typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value)) indexById.set(value, entry.index)
    }
  }
  if (!indexById.size) return { byIndex: {}, summary: { P0: 0, P1: 0, P2: 0 }, coverage: [] }

  const result = runCertifier(snapshot, { mode: 'full', today, scope: { kind: 'window', since, horizonDays: 0 }, generatedAt: nowIso })
  const byIndex = {}
  const summary = { P0: 0, P1: 0, P2: 0 }
  for (const issue of result.issues) {
    const ids = [issue.entityId, ...(issue.related || [])]
    const index = ids.map((id) => indexById.get(id)).find((value) => value !== undefined)
    if (index === undefined) continue
    ;(byIndex[index] ||= []).push({
      priority: issue.priority,
      check: issue.check,
      title: issue.title,
      evidence: issue.evidence,
      proposal: issue.proposal,
    })
    summary[issue.priority] = (summary[issue.priority] || 0) + 1
  }
  for (const list of Object.values(byIndex)) list.sort((a, b) => a.priority.localeCompare(b.priority))
  return {
    byIndex,
    summary,
    coverage: result.coverage.filter((item) => item.status === 'failed').map((item) => ({ id: item.id, note: item.note })),
  }
}
