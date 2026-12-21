// HC-EDITORIAL-INBOX-01 · Modelo puro de la Bandeja editorial.
//
// La Bandeja no tiene tablas propias. Lee los lotes del importador gobernado
// (bulk_imports + bulk_import_items) que siguen sin aplicar y agrupa sus filas
// en «propuestas»: una novedad que el administrador entiende y decide de una vez
// (un acompañamiento con sus Fuentes, una Banda con su ficha, un disco con sus
// pistas…). Las decisiones se guardan en bulk_imports.metadata.editorial y el
// historial en audit_log. Este módulo no lee ni escribe la base: solo calcula.

import { sourceUrlVariants } from '../sources/source-url.js'
import { DECISION_STATES } from './inbox-labels.js'

export const EDITORIAL_META_VERSION = 1
export const OPEN_BATCH_STATUSES = Object.freeze(['staging', 'ready'])
export const AUDIT_OBJECT_TYPE = 'editorial_proposal'

// Filas de apoyo: nunca son una propuesta por sí mismas si tienen a quién servir.
const SOURCE_TABLES = new Set(['sources', 'source_links'])

// Tablas cuya clave es entity_id (la fila de `entities` con ese id forma parte
// de la misma propuesta).
const ENTITY_KEYED = new Set(['bands', 'agents', 'marches', 'heritage_assets', 'steps', 'brotherhoods', 'images', 'events'])

// Filas hijas: se unen a la propuesta de su madre si la madre viene en el lote.
// Si no viene, las de GROUP_ORPHANS se agrupan por madre (todas las pistas de un
// mismo disco forman una propuesta).
const PARENT_COLUMNS = Object.freeze({
  outing_music_assignments: ['music_position_id'],
  band_release_tracks: ['release_id'],
  band_release_sources: ['release_id'],
  march_authors: ['march_entity_id'],
  heritage_interventions: ['target_entity_id'],
  cult_occurrences: ['cult_id'],
  cult_occurrence_days: ['cult_occurrence_id'],
  cult_entities: ['cult_id'],
  outing_entities: ['outing_id'],
  crew_event_steps: ['event_entity_id'],
  crew_event_agents: ['event_entity_id'],
  concert_event_bands: ['event_entity_id'],
})
const GROUP_ORPHANS = new Set(['band_release_tracks', 'band_release_sources', 'outing_music_assignments', 'cult_occurrence_days'])

// Qué fila manda en la tarjeta cuando una propuesta reúne varias.
const MAIN_RANK = [
  'music_accompaniment_periods', 'outing_music_positions', 'outings', 'events', 'cults', 'cult_occurrences',
  'bands', 'marches', 'agents', 'heritage_assets', 'band_releases', 'band_premieres', 'band_agents', 'band_names',
  'heritage_interventions', 'march_authors', 'outing_music_assignments', 'band_release_tracks', 'band_release_sources',
  'entities', 'source_links', 'sources',
]
const rankOf = (table) => {
  const index = MAIN_RANK.indexOf(table)
  return index === -1 ? MAIN_RANK.length - 3 : index
}

// Columnas que nunca se editan desde la Bandeja: claves, relaciones y estado
// (todo entra en borrador y se publica desde su editor).
const LOCKED_COLUMNS = new Set(['id', 'entity_id', 'status', 'slug', 'entity_type', 'created_at', 'updated_at'])

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (value) => typeof value === 'string' && UUID.test(value)

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export function ownIdOf(table, data = {}) {
  if (data.id != null) return String(data.id)
  if (ENTITY_KEYED.has(table) && data.entity_id != null) return String(data.entity_id)
  return null
}

export function primaryColumnOf(table, data = {}) {
  if (data.id != null) return 'id'
  if (ENTITY_KEYED.has(table) && data.entity_id != null) return 'entity_id'
  return null
}

function canonicalUrl(url) {
  try {
    return sourceUrlVariants(url)[0] || String(url || '')
  } catch {
    return String(url || '')
  }
}

function itemErrors(item) {
  const list = Array.isArray(item.validation_errors) ? item.validation_errors : []
  const errors = list.map((entry) => (typeof entry === 'string' ? entry : entry?.message || JSON.stringify(entry)))
  if (item.status === 'invalid' && !errors.length) errors.push('El preflight del importador marcó este registro como inválido.')
  if (item.status === 'failed' && item.error_text) errors.push(item.error_text)
  return errors
}

function sourceRefsOf(record) {
  const urls = []
  const ids = []
  for (const ref of Object.values(record?.refs || {})) {
    if (ref?.table === 'sources' && isObject(ref.match)) {
      if (ref.match.url) urls.push(canonicalUrl(ref.match.url))
      if (ref.match.id) ids.push(String(ref.match.id))
    }
  }
  if (isUuid(record?.data?.source_id)) ids.push(record.data.source_id)
  return { urls, ids }
}

/**
 * Agrupa las filas de un lote en propuestas.
 *
 * @param {Array} items   filas de bulk_import_items del lote (con record)
 * @param {object} options
 * @param {string} options.importId
 * @param {Map}    options.existing  `${tabla}:${id}` → fila actual de la base (para
 *                                   encontrar la madre de una actualización parcial)
 */
export function groupBatchProposals(items = [], { importId = '', existing = new Map() } = {}) {
  const rows = [...items]
    .filter((item) => isObject(item?.record) && isObject(item.record.data))
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      const record = item.record
      const table = record.table || item.table_name
      const ownId = ownIdOf(table, record.data)
      const current = ownId ? existing.get(`${table}:${ownId}`) : null
      return {
        item,
        position: item.position,
        table,
        record,
        ownId,
        merged: { ...(current || {}), ...record.data },
        effectiveOperation: item.result?.effective_operation || null,
        errors: itemErrors(item),
      }
    })

  const byOwnId = new Map()
  for (const row of rows) {
    if (row.ownId && !SOURCE_TABLES.has(row.table)) {
      const list = byOwnId.get(row.ownId) || []
      list.push(row)
      byOwnId.set(row.ownId, list)
    }
  }

  const proposals = new Map()
  const keyOfRow = new Map() // position → key
  const keyOfId = new Map() // ownId → key

  function open(key, row, extra = {}) {
    const proposal = { key, importId, localKey: key, rows: [row], ...extra }
    proposals.set(key, proposal)
    keyOfRow.set(row.position, key)
    if (row.ownId) keyOfId.set(row.ownId, key)
    return proposal
  }
  function join(key, row) {
    proposals.get(key).rows.push(row)
    keyOfRow.set(row.position, key)
    if (row.ownId && !keyOfId.has(row.ownId)) keyOfId.set(row.ownId, key)
  }

  const parentIdOf = (row) => {
    for (const column of PARENT_COLUMNS[row.table] || []) {
      const value = row.merged[column]
      if (value != null) return { column, value: String(value) }
    }
    return null
  }
  const parentInBatch = (row) => {
    const parent = parentIdOf(row)
    if (!parent) return null
    const candidates = (byOwnId.get(parent.value) || []).filter((candidate) => candidate.position !== row.position)
    return candidates.length ? parent : null
  }

  // 1. Raíces: filas que no son de apoyo, no son la `entities` de otra fila y no
  //    cuelgan de una madre incluida en el lote.
  for (const row of rows) {
    if (SOURCE_TABLES.has(row.table)) continue
    if (row.table === 'entities' && (byOwnId.get(row.ownId) || []).some((other) => other.table !== 'entities')) continue
    if (parentInBatch(row)) continue
    const orphanParent = GROUP_ORPHANS.has(row.table) ? parentIdOf(row) : null
    if (orphanParent) {
      // Misma madre, misma propuesta (las pistas y las fuentes de un mismo disco).
      const groupKey = `g:${orphanParent.column}:${orphanParent.value}`
      const existingKey = [...proposals.values()].find((proposal) => proposal.groupKey === groupKey)?.key
      if (existingKey) join(existingKey, row)
      else open(String(row.position), row, { groupKey })
      continue
    }
    open(String(row.position), row)
  }

  // 2. Filas `entities` de una ficha específica y filas hijas, hasta que no cambie nada.
  let pending = rows.filter((row) => !SOURCE_TABLES.has(row.table) && !keyOfRow.has(row.position))
  for (let guard = 0; pending.length && guard < 10; guard += 1) {
    const next = []
    for (const row of pending) {
      const target = row.table === 'entities'
        ? keyOfId.get(row.ownId)
        : keyOfId.get(parentIdOf(row)?.value)
      if (target) join(target, row)
      else next.push(row)
    }
    if (next.length === pending.length) break
    pending = next
  }
  for (const row of pending) open(String(row.position), row)

  // 3. Vínculos de Fuente: se unen a la propuesta del dato que documentan. Si el
  //    dato ya existe en la base, los vínculos a ese mismo dato forman una propuesta.
  for (const row of rows.filter((candidate) => candidate.table === 'source_links')) {
    const targets = Object.entries(row.record.data).filter(([column, value]) => !['id', 'source_id'].includes(column) && isUuid(value))
    const target = targets.map(([, value]) => keyOfId.get(value)).find(Boolean)
    if (target) {
      join(target, row)
      continue
    }
    const [column, value] = targets[0] || []
    const groupKey = column ? `g:link:${column}:${value}` : null
    const existingKey = groupKey ? [...proposals.values()].find((proposal) => proposal.groupKey === groupKey)?.key : null
    if (existingKey) join(existingKey, row)
    else open(String(row.position), row, groupKey ? { groupKey, linkTarget: { column, value } } : {})
  }

  // 4. Fuentes: filas de apoyo compartidas. Se guardan por URL e id.
  const sourceRows = rows.filter((row) => row.table === 'sources')
  const sourcesByUrl = new Map()
  const sourcesById = new Map()
  for (const row of sourceRows) {
    if (row.record.data.url) sourcesByUrl.set(canonicalUrl(row.record.data.url), row)
    if (row.ownId) sourcesById.set(row.ownId, row)
  }

  const list = [...proposals.values()].map((proposal) => {
    const ordered = [...proposal.rows].sort((a, b) => rankOf(a.table) - rankOf(b.table) || a.position - b.position)
    const main = ordered[0]
    const ownIds = new Set(proposal.rows.map((row) => row.ownId).filter(Boolean))

    const sourceUrls = new Set()
    const externalSourceIds = new Set()
    const supportPositions = new Set()
    for (const row of proposal.rows) {
      const refs = sourceRefsOf(row.record)
      for (const url of refs.urls) {
        sourceUrls.add(url)
        const source = sourcesByUrl.get(url)
        if (source) supportPositions.add(source.position)
      }
      for (const id of refs.ids) {
        const source = sourcesById.get(id)
        if (source) {
          supportPositions.add(source.position)
          if (source.record.data.url) sourceUrls.add(canonicalUrl(source.record.data.url))
        } else {
          externalSourceIds.add(id)
        }
      }
    }

    const dependsOn = new Set()
    for (const row of proposal.rows) {
      for (const [column, value] of Object.entries(row.record.data)) {
        if (column === 'id' || !isUuid(value) || ownIds.has(value)) continue
        const key = keyOfId.get(value)
        if (key && key !== proposal.key) dependsOn.add(key)
      }
    }

    const errors = proposal.rows.flatMap((row) => row.errors.map((message) => ({ position: row.position, table: row.table, message })))
    const supportErrors = [...supportPositions]
      .map((position) => sourceRows.find((row) => row.position === position))
      .filter(Boolean)
      .flatMap((row) => row.errors.map((message) => ({ position: row.position, table: row.table, message })))

    return {
      key: proposal.key,
      importId,
      mainPosition: main.position,
      mainItemId: main.item.id || null,
      table: main.table,
      operation: main.effectiveOperation || (main.record.operation === 'upsert' ? 'update' : 'insert'),
      mainRecord: main.record,
      mainId: main.ownId,
      mainPrimaryColumn: primaryColumnOf(main.table, main.record.data),
      positions: proposal.rows.map((row) => row.position).sort((a, b) => a - b),
      tables: [...new Set(proposal.rows.map((row) => row.table))],
      rows: proposal.rows
        .sort((a, b) => a.position - b.position)
        .map((row) => ({ position: row.position, table: row.table, ownId: row.ownId, operation: row.effectiveOperation, data: row.record.data })),
      ownIds: [...ownIds],
      supportPositions: [...supportPositions].sort((a, b) => a - b),
      sourceUrls: [...sourceUrls],
      externalSourceIds: [...externalSourceIds],
      dependsOn: [...dependsOn],
      linkTarget: proposal.linkTarget || null,
      errors: [...errors, ...supportErrors],
    }
  })

  return list.sort((a, b) => a.mainPosition - b.mainPosition)
}

// ── Metadatos editoriales del lote ─────────────────────────────────────────

export function editorialMetaOf(batch) {
  const metadata = isObject(batch?.metadata) ? batch.metadata : {}
  const editorial = isObject(metadata.editorial) ? metadata.editorial : {}
  return {
    version: EDITORIAL_META_VERSION,
    decisions: isObject(editorial.decisions) ? editorial.decisions : {},
    publications: Array.isArray(editorial.publications) ? editorial.publications : [],
    summary: isObject(editorial.summary) ? editorial.summary : null,
    certification: isObject(editorial.certification) ? editorial.certification : null,
    opened_at: editorial.opened_at || null,
  }
}

export function withEditorialMeta(batch, editorial) {
  const metadata = isObject(batch?.metadata) ? { ...batch.metadata } : {}
  metadata.editorial = { ...editorial, version: EDITORIAL_META_VERSION }
  return metadata
}

// HC-EDITORIAL-INBOX-01/02: un lote de origen que se decide en la Bandeja no se
// aplica entero desde aquí. Basta con una decisión o con un lote de publicación
// ya preparado: así, aunque se deshagan todas las decisiones, lo ya publicado no
// se vuelve a aplicar por segunda vez desde el expediente original.
export function isUnderEditorialReview(batch) {
  const metadata = batch?.metadata
  if (!metadata || typeof metadata !== 'object' || metadata.editorial_origin_import_id) return false
  const editorial = metadata.editorial
  if (!editorial || typeof editorial !== 'object') return false
  const decisions = editorial.decisions
  const hasDecisions = Boolean(decisions && typeof decisions === 'object' && Object.keys(decisions).length)
  const hasPublications = Array.isArray(editorial.publications) && editorial.publications.length > 0
  return hasDecisions || hasPublications
}

export function isEditorialPublicationBatch(batch) {
  return Boolean(batch?.metadata?.editorial_origin_import_id)
}

/**
 * Aplica una decisión a varias propuestas. Idempotente: si una propuesta ya
 * tiene ese estado (y la misma nota), no hay cambio ni línea de historial.
 */
export function applyDecisions(editorial, keys = [], { state, note = '' } = {}, actor = {}, now = new Date()) {
  if (!DECISION_STATES.includes(state)) throw new Error('Decisión no válida.')
  const decisions = { ...editorial.decisions }
  const changes = []
  const cleanNote = String(note || '').trim().slice(0, 500)
  for (const key of [...new Set(keys.map(String))]) {
    const previous = decisions[key] || null
    const previousState = previous?.state || 'pending'
    if (previousState === state && (previous?.note || '') === cleanNote) continue
    if (state === 'pending' && !previous?.edits) {
      delete decisions[key]
    } else {
      decisions[key] = {
        ...(previous || {}),
        state,
        note: cleanNote || null,
        at: now.toISOString(),
        by: actor.id || null,
        by_name: actor.name || null,
      }
    }
    changes.push({ key, from: previousState, to: state, note: cleanNote || null })
  }
  return { editorial: { ...editorial, decisions }, changes }
}

// ── Edición ─────────────────────────────────────────────────────────────────

export function editableColumns(record) {
  return Object.entries(record?.data || {})
    .filter(([column, value]) => !LOCKED_COLUMNS.has(column) && !column.endsWith('_id') && !isUuid(value)
      && (value === null || ['string', 'number', 'boolean'].includes(typeof value)))
    .map(([column, value]) => ({ column, type: typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'string', original: value }))
}

function coerce(type, value) {
  if (value === null || value === undefined) return null
  if (type === 'boolean') return value === true || value === 'true' || value === 'on'
  if (type === 'number') {
    const text = String(value).trim()
    if (!text) return null
    const number = Number(text)
    if (!Number.isFinite(number)) throw new Error(`«${text}» no es un número.`)
    return Number.isInteger(number) ? number : number
  }
  const text = String(value).replace(/\r\n/g, '\n').trim()
  return text ? text.slice(0, 8000) : null
}

/**
 * Devuelve la edición resultante (solo columnas que difieren del original) y el
 * antes/después respecto a lo que la propuesta decía hasta ahora.
 */
export function applyEdit(editorial, key, record, input = {}, actor = {}, now = new Date()) {
  const columns = new Map(editableColumns(record).map((entry) => [entry.column, entry]))
  const previous = editorial.decisions[String(key)] || null
  const previousEdits = isObject(previous?.edits) ? previous.edits : {}
  const nextEdits = { ...previousEdits }
  const before = {}
  const after = {}

  for (const [column, raw] of Object.entries(input || {})) {
    const entry = columns.get(column)
    if (!entry) throw new Error(`El campo «${column}» no se puede editar desde la Bandeja.`)
    const value = coerce(entry.type === 'string' && typeof entry.original !== 'string' ? 'string' : entry.type, raw)
    const current = Object.hasOwn(previousEdits, column) ? previousEdits[column] : entry.original
    if (value === current) continue
    before[column] = current
    after[column] = value
    if (value === entry.original) delete nextEdits[column]
    else nextEdits[column] = value
  }

  if (!Object.keys(after).length) return { editorial, change: null }

  const decisions = { ...editorial.decisions }
  const base = previous || { state: 'pending' }
  const decision = { ...base, at: now.toISOString(), by: actor.id || null, by_name: actor.name || null, edited_at: now.toISOString() }
  if (Object.keys(nextEdits).length) decision.edits = nextEdits
  else delete decision.edits
  if (decision.state === 'pending' && !decision.edits) delete decisions[String(key)]
  else decisions[String(key)] = decision
  return { editorial: { ...editorial, decisions }, change: { key: String(key), before, after } }
}

export function effectiveRecord(record, edits) {
  if (!isObject(edits) || !Object.keys(edits).length) return record
  return { ...record, data: { ...record.data, ...edits } }
}

// ── Estado, conflictos y resumen ───────────────────────────────────────────

/**
 * @param {object} proposal  propuesta de groupBatchProposals
 * @param {object} context
 *   decision      decisión guardada (o null)
 *   published     true si ya está aplicada (lote de publicación o la base)
 *   inPublication lote de publicación preparado y aún sin aplicar
 */
export function proposalState(proposal, { decision = null, published = false } = {}) {
  if (published) return 'published'
  return decision?.state || 'pending'
}

export function blockingConflicts(conflicts = []) {
  return conflicts.filter((conflict) => conflict.level === 'block')
}

/**
 * Conflictos que no dependen de la red: preflight inválido, misma clave en dos
 * lotes abiertos con datos distintos y dependencias rechazadas.
 */
export function structuralConflicts(proposals = [], decisionsByKey = new Map()) {
  const conflicts = new Map(proposals.map((proposal) => [proposal.uid, []]))
  const add = (uid, conflict) => conflicts.get(uid)?.push(conflict)

  for (const proposal of proposals) {
    for (const error of proposal.errors) {
      add(proposal.uid, { level: 'block', code: 'preflight', message: `Registro ${error.position + 1} (${error.table}): ${error.message}` })
    }
  }

  const byTarget = new Map()
  for (const proposal of proposals) {
    if (!proposal.mainId) continue
    const target = `${proposal.table}:${proposal.mainId}`
    const list = byTarget.get(target) || []
    list.push(proposal)
    byTarget.set(target, list)
  }
  for (const list of byTarget.values()) {
    if (list.length < 2) continue
    const signatures = new Set(list.map((proposal) => JSON.stringify(proposal.mainRecord.data)))
    for (const proposal of list) {
      const others = list.filter((other) => other.uid !== proposal.uid)
      add(proposal.uid, {
        level: signatures.size > 1 ? 'warn' : 'info',
        code: 'other-batch',
        message: signatures.size > 1
          ? `El mismo registro se propone con otros datos en ${others.map((other) => `«${other.batchLabel || other.importId}»`).join(', ')}. Aprueba solo una versión.`
          : `También llega, idéntico, en ${others.map((other) => `«${other.batchLabel || other.importId}»`).join(', ')}.`,
        related: others.map((other) => other.uid),
      })
    }
  }

  const byUid = new Map(proposals.map((proposal) => [proposal.uid, proposal]))
  for (const proposal of proposals) {
    for (const dependency of proposal.dependsOnUids || []) {
      const decision = decisionsByKey.get(dependency)
      if (decision?.state === 'rejected') {
        add(proposal.uid, { level: 'block', code: 'dependency-rejected', message: `Depende de una propuesta rechazada: ${byUid.get(dependency)?.title || dependency}.`, related: [dependency] })
      }
    }
  }
  return conflicts
}

// ── Acompañamientos ya documentados (HC-EDITORIAL-INBOX-02) ────────────────
//
// Un alta de acompañamiento puede repetir lo que ya está en la base con otra
// clave: misma Hermandad, misma Banda, mismo sitio en el cortejo y años que se
// solapan (p. ej. «Santa Ana 2004» cuando ya existe «Santa Ana 2004–2018» tras el
// mismo palio). No bloquea: avisa para que el editor no lo duplique.
// Los puestos musicales por salida (outing_music_positions/assignments) no se
// comparan: conviven por diseño con su acompañamiento (241 de 256 en las
// estaciones de penitencia publicadas) y alimentan las próximas salidas.

function plainText(value = '') {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

// Cruz de Guía y paso son sitios distintos del cortejo aunque falte el paso.
export function cortejoZone(position = '') {
  return /cruz de guia/.test(plainText(position)) ? 'cruz' : 'paso'
}

function yearNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const year = Number(value)
  return Number.isFinite(year) ? year : null
}

function sameCortejoPlace(a = {}, b = {}) {
  if (a.step_entity_id && b.step_entity_id) return a.step_entity_id === b.step_entity_id
  return cortejoZone(a.position) === cortejoZone(b.position)
}

function rangesOverlap(a = {}, b = {}) {
  const fromA = yearNumber(a.year_from) ?? -Infinity
  const toA = yearNumber(a.year_to) ?? Infinity
  const fromB = yearNumber(b.year_from) ?? -Infinity
  const toB = yearNumber(b.year_to) ?? Infinity
  return fromA <= toB && fromB <= toA
}

/**
 * Acompañamientos existentes que ya cubren lo que propone un alta.
 * @param {object} row      { table, data } de la fila propuesta
 * @param {Array}  periods  acompañamientos existentes de esa Hermandad
 */
export function duplicateAccompaniments(row = {}, periods = []) {
  const data = row.data || {}
  if (row.table !== 'music_accompaniment_periods' || !isUuid(data.band_entity_id) || !isUuid(data.brotherhood_entity_id)) return []
  return periods.filter((period) => period
    && period.id !== data.id
    && period.status !== 'archived'
    && period.band_entity_id === data.band_entity_id
    && period.brotherhood_entity_id === data.brotherhood_entity_id
    && sameCortejoPlace(data, period)
    && rangesOverlap(data, period))
}

export function summarizeProposals(proposals = []) {
  const summary = { detected: proposals.length, pending: 0, approved: 0, postponed: 0, rejected: 0, published: 0, conflicts: 0 }
  for (const proposal of proposals) {
    summary[proposal.state] = (summary[proposal.state] || 0) + 1
    if (proposal.hasConflict && !['published', 'rejected'].includes(proposal.state)) summary.conflicts += 1
  }
  return summary
}

// ── Filtros ─────────────────────────────────────────────────────────────────

const STATE_FILTER_MATCH = {
  pendientes: (proposal) => proposal.state === 'pending',
  aprobadas: (proposal) => proposal.state === 'approved',
  aplazadas: (proposal) => proposal.state === 'postponed',
  rechazadas: (proposal) => proposal.state === 'rejected',
  publicadas: (proposal) => proposal.state === 'published',
  conflictos: (proposal) => proposal.hasConflict && !['published', 'rejected'].includes(proposal.state),
  todas: () => true,
}

const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function normalizeFilters(input = {}) {
  const pick = (key) => (typeof input[key] === 'string' ? input[key].trim().slice(0, 200) : '')
  const estado = pick('estado')
  const page = Number.parseInt(pick('pagina'), 10)
  return {
    estado: STATE_FILTER_MATCH[estado] ? estado : 'pendientes',
    hermandad: pick('hermandad'),
    municipio: pick('municipio'),
    tipo: pick('tipo'),
    fuente: pick('fuente'),
    lote: pick('lote'),
    desde: ['1', '7', '30'].includes(pick('desde')) ? pick('desde') : '',
    vista: pick('vista') === 'lista' ? 'lista' : '',
    q: pick('q'),
    pagina: Number.isInteger(page) && page > 0 ? page : 1,
  }
}

export function filterProposals(proposals = [], filters = {}, now = new Date()) {
  const f = normalizeFilters(filters)
  const since = f.desde ? now.getTime() - Number(f.desde) * 86_400_000 : null
  const query = fold(f.q)
  return proposals.filter((proposal) => {
    if (!STATE_FILTER_MATCH[f.estado](proposal)) return false
    if (f.hermandad && proposal.brotherhood?.id !== f.hermandad) return false
    if (f.municipio && proposal.municipality?.id !== f.municipio) return false
    if (f.tipo && proposal.table !== f.tipo) return false
    if (f.fuente && !(proposal.sourceDomains || []).includes(f.fuente)) return false
    if (f.lote && proposal.importId !== f.lote) return false
    if (since && new Date(proposal.detectedAt).getTime() < since) return false
    if (query && !fold(`${proposal.title} ${proposal.subtitle || ''} ${proposal.brotherhood?.name || ''} ${proposal.batchLabel || ''}`).includes(query)) return false
    return true
  })
}

// ── Orden por urgencia y cola por lotes (HC-EDITORIAL-INBOX-03) ────────────

// Fechas de Agenda: un acto próximo caduca; un estreno o un periodo histórico no.
const AGENDA_DATE_COLUMNS = ['event_date', 'cult_date', 'outing_date', 'call_date']
const DAY = /^(\d{4}-\d{2}-\d{2})/

const madridDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(now)

/** Fecha (AAAA-MM-DD) del acto de Agenda de la propuesta, si es de hoy en adelante. */
export function proposalUpcomingDate(proposal, now = new Date()) {
  const data = proposal?.mainRecord?.data || {}
  const today = madridDay(now)
  for (const column of AGENDA_DATE_COLUMNS) {
    const match = DAY.exec(String(data[column] || ''))
    if (match && match[1] >= today) return match[1]
  }
  return ''
}

/**
 * Primero lo que tiene conflictos (hay que mirarlo una a una), después lo que
 * tiene fecha próxima, y al final lo que no caduca (archivo histórico). Estable.
 */
export function sortByUrgency(proposals = [], now = new Date()) {
  return proposals
    .map((proposal, index) => ({ proposal, index, date: proposalUpcomingDate(proposal, now) }))
    .sort((a, b) => {
      if (Boolean(a.proposal.hasConflict) !== Boolean(b.proposal.hasConflict)) return a.proposal.hasConflict ? -1 : 1
      if (a.date !== b.date) return !a.date ? 1 : !b.date ? -1 : a.date.localeCompare(b.date)
      return a.index - b.index
    })
    .map((entry) => entry.proposal)
}

/** Lo que se puede aprobar de una vez en un lote: pendientes sin ningún conflicto. */
export function readyToApprove(proposals = []) {
  return proposals.filter((proposal) => proposal.state === 'pending' && !proposal.hasConflict && !proposal.hasBlockingConflict)
}

/**
 * Cola de trabajos: un elemento por lote con pendientes, con cuántas se pueden
 * aprobar en bloque, cuántas tienen conflicto y su próxima fecha de Agenda.
 */
export function batchQueue(proposals = [], batches = [], now = new Date()) {
  const byBatch = new Map()
  for (const proposal of proposals) {
    if (proposal.state !== 'pending') continue
    const list = byBatch.get(proposal.importId) || []
    list.push(proposal)
    byBatch.set(proposal.importId, list)
  }
  return batches
    .filter((batch) => byBatch.has(batch.id))
    .map((batch) => {
      const pending = byBatch.get(batch.id)
      const dates = pending.map((proposal) => proposalUpcomingDate(proposal, now)).filter(Boolean).sort()
      const kinds = new Map()
      for (const proposal of pending) kinds.set(proposal.kindLabel, (kinds.get(proposal.kindLabel) || 0) + 1)
      return {
        id: batch.id,
        label: batch.label,
        createdAt: batch.createdAt,
        origin: batch.origin || '',
        pending: pending.length,
        ready: readyToApprove(pending).length,
        conflicts: pending.filter((proposal) => proposal.hasConflict).length,
        nextDate: dates[0] || '',
        kinds: [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([label, count]) => ({ label, count })),
      }
    })
    .sort((a, b) => {
      if (a.nextDate !== b.nextDate) return !a.nextDate ? 1 : !b.nextDate ? -1 : a.nextDate.localeCompare(b.nextDate)
      if (Boolean(a.conflicts) !== Boolean(b.conflicts)) return a.conflicts ? -1 : 1
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    })
}

// Opciones de los filtros, con su número de propuestas (sobre el estado elegido).
export function filterFacets(proposals = []) {
  const count = (map, id, label) => {
    if (!id) return
    const entry = map.get(id) || { id, label, count: 0 }
    entry.count += 1
    map.set(id, entry)
  }
  const brotherhoods = new Map()
  const municipalities = new Map()
  const kinds = new Map()
  const sources = new Map()
  const batches = new Map()
  for (const proposal of proposals) {
    count(brotherhoods, proposal.brotherhood?.id, proposal.brotherhood?.name)
    count(municipalities, proposal.municipality?.id, proposal.municipality?.name)
    count(kinds, proposal.table, proposal.kindLabel)
    for (const domain of proposal.sourceDomains || []) count(sources, domain, domain)
    count(batches, proposal.importId, proposal.batchLabel)
  }
  const sorted = (map) => [...map.values()].sort((a, b) => String(a.label).localeCompare(String(b.label), 'es'))
  return { brotherhoods: sorted(brotherhoods), municipalities: sorted(municipalities), kinds: sorted(kinds), sources: sorted(sources), batches: sorted(batches) }
}

// ── Publicación ────────────────────────────────────────────────────────────

/**
 * Qué se puede publicar de un lote: las propuestas aprobadas sin conflictos que
 * bloqueen, cuyas dependencias estén aprobadas o ya publicadas. Devuelve los
 * registros (con las ediciones) en el orden original y la posición de origen de
 * cada uno, para el lote de publicación del importador gobernado.
 */
export function buildPublicationPlan(proposals = [], items = [], { appliedPositions = new Set() } = {}) {
  const byKey = new Map(proposals.map((proposal) => [proposal.key, proposal]))
  const blocked = new Map()
  const candidates = proposals.filter((proposal) => proposal.state === 'approved' && !proposal.publicationImportId)

  for (const proposal of candidates) {
    const reasons = blockingConflicts(proposal.conflicts || []).map((conflict) => conflict.message)
    if (reasons.length) blocked.set(proposal.key, reasons)
  }

  let changed = true
  for (let guard = 0; changed && guard < 20; guard += 1) {
    changed = false
    for (const proposal of candidates) {
      if (blocked.has(proposal.key)) continue
      for (const dependencyKey of proposal.dependsOn || []) {
        const dependency = byKey.get(dependencyKey)
        if (!dependency) continue
        const ready = dependency.state === 'published'
          || (dependency.state === 'approved' && !blocked.has(dependency.key) && !dependency.publicationImportId)
        if (!ready) {
          const why = dependency.publicationImportId
            ? 'aplica antes su lote de publicación'
            : dependency.state === 'approved' ? 'está bloqueada' : 'sin aprobar'
          blocked.set(proposal.key, [`Necesita también: ${dependency.title || dependency.kindLabel} (${why}).`])
          changed = true
          break
        }
      }
    }
  }

  const included = candidates.filter((proposal) => !blocked.has(proposal.key))
  const itemsByPosition = new Map(items.map((item) => [item.position, item]))
  const editsByPosition = new Map(included.map((proposal) => [proposal.mainPosition, proposal.decision?.edits || null]))
  const positions = [...new Set(included.flatMap((proposal) => [...proposal.positions, ...proposal.supportPositions]))].sort((a, b) => a - b)

  const records = []
  const originPositions = []
  const alreadyApplied = []
  for (const position of positions) {
    const item = itemsByPosition.get(position)
    if (!item?.record) continue
    // HC-EDITORIAL-INBOX-02: una fila del lote de origen que ya se aplicó en un
    // lote de publicación anterior (p. ej. la Fuente compartida con propuestas
    // ya publicadas) no vuelve a entrar: el importador la resuelve en la base.
    if (appliedPositions.has(position)) {
      alreadyApplied.push(position)
      continue
    }
    records.push(effectiveRecord(item.record, editsByPosition.get(position)))
    originPositions.push(position)
  }

  return {
    included: included.map((proposal) => proposal.key),
    blocked: [...blocked.entries()].map(([key, reasons]) => ({ key, title: byKey.get(key)?.title || key, reasons })),
    records,
    originPositions,
    alreadyApplied,
  }
}

// Serialización estable (claves ordenadas) para la huella de un lote.
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (isObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  return JSON.stringify(value ?? null)
}

// ── Antes / ahora ──────────────────────────────────────────────────────────

const HIDDEN_DIFF_COLUMNS = new Set(['id', 'created_at', 'updated_at'])

export function diffRows(current, proposed = {}) {
  const changes = []
  for (const [column, value] of Object.entries(proposed)) {
    if (HIDDEN_DIFF_COLUMNS.has(column)) continue
    const before = current ? (current[column] ?? null) : null
    const after = value ?? null
    if (current && stableStringify(before) === stableStringify(after)) continue
    changes.push({ column, before, after })
  }
  return changes
}

export function sameAsExisting(current, proposed = {}) {
  if (!current) return false
  return Object.entries(proposed).every(([column, value]) => HIDDEN_DIFF_COLUMNS.has(column) || stableStringify(current[column] ?? null) === stableStringify(value ?? null))
}
