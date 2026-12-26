// HC-AUTOMATION-02 · Circuito editorial del vigía (lógica pura, sin red ni base).
//
// Vigía → Ingesta estructurada (document_imports en «review») → el editor
// decide y genera el lote → Bandeja editorial → Importar (Apply). El vigía nunca
// crea lotes ni publica: deja propuestas revisables, igual que si un editor
// hubiera pegado el JSON en Panel → Datos → Ingesta estructurada.
//
// Cada propuesta detectada acaba en una de cuatro clases:
//   · nueva         → convocatoria que no está en Hilo
//   · rectificacion → cambio de fecha u hora de un acto: se revisa, no se crea otro
//   · cancelacion   → suspensión de un acto: se revisa, no se crea otro
//   · duplicado     → ya está en Hilo o ya se propuso en una ejecución anterior

import { createHash } from 'node:crypto'
import { canonicalUrl, eventKeys, stableId } from './extract.js'

export const WATCH_JOB = 'source-watch'
export const WATCH_ORIGIN = 'vigia'
export const WATCH_RUN_VERSION = 2
export const OUTCOMES = ['nueva', 'rectificacion', 'cancelacion', 'duplicado']

// Límites por ejecución (Vercel corta a los 60 s; el resto, en la siguiente).
export const WATCH_LIMITS = Object.freeze({
  sourcesPerRun: 16,
  timeBudgetMs: 45_000,
  // Parte del presupuesto para leer webs; el resto, para el motor y guardar.
  readShare: 0.75,
  maxDocumentsPerRun: 12,
})

export function watchEnabled(env = process.env) {
  // Al revés que la purga: apagado salvo que se encienda expresamente.
  return String(env.SOURCE_WATCH_ENABLED || '').toLowerCase() === 'true'
}

export function sha256(text) {
  return createHash('sha256').update(String(text)).digest('hex')
}

// Identificador fijo (UUID v5) para que la clave primaria impida guardar dos
// veces lo mismo cuando coinciden dos ejecuciones. No hace falta tabla ni bloqueo.
export function uuidFrom(...parts) {
  const hex = sha256(parts.join('|')).slice(0, 32).split('')
  hex[12] = '5'
  hex[16] = '89ab'[parseInt(hex[16], 16) % 4]
  return hex.join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

// ── Historial de citas propuestas ────────────────────────────────────────────
// Lo mínimo de cada cita enviada a revisión (unos 100 bytes): permite comparar
// una lectura nueva con la versión anterior aunque la web no avise del cambio.
// e cita · s cita sin fecha · k tipo · d fecha · h hora · f fecha fin · c cambio · p cita anterior
export function factOf(proposal, outcome = '') {
  const { record } = proposal
  const fact = { id: proposal.id, e: proposal.event, s: proposal.slot, k: record.tipo, d: record.fecha || record.fecha_inicio, h: record.hora, f: record.fecha_fin, c: outcome === 'nueva' ? '' : outcome, p: proposal.previous && proposal.previous.e !== proposal.event ? proposal.previous.e : '' }
  return Object.fromEntries(Object.entries(fact).filter(([, value]) => value))
}

// Propuestas anteriores a esta versión: se deducen de sus registros.
export function factsFromRecords(ids = [], records = []) {
  return ids.map((id, index) => {
    const raw = records[index]?.raw
    if (!raw?.fuente_url || !canonicalUrl(raw.fuente_url)) return null
    const { event, slot } = eventKeys(raw)
    return factOf({ id, event, slot, record: raw }, raw.cambio || '')
  }).filter(Boolean)
}

export function buildHistory(rows = []) {
  const ids = new Set()
  const events = new Map()
  for (const row of rows) {
    for (const id of row.ids || []) ids.add(id)
    for (const fact of row.facts || []) {
      events.set(fact.e, { ...fact, n: (events.get(fact.e)?.n || 0) + 1 })
      if (fact.p && events.has(fact.p)) events.get(fact.p).moved = true
    }
  }
  return { ids, events }
}

const when = (fact) => [fact.d, fact.f ? `a ${fact.f}` : '', fact.h ? `${fact.h} h` : 'sin hora'].filter(Boolean).join(' ')

// Compara las citas de una web con lo que el vigía propuso antes. Un cambio de
// hora o de día sin avisar pasa a ser una rectificación vinculada a la cita
// anterior; siempre llega desmarcada, porque es una deducción.
export function compareWithHistory(group, history, today) {
  const datesBySlot = new Map()
  for (const proposal of group) {
    if (!datesBySlot.has(proposal.slot)) datesBySlot.set(proposal.slot, new Set())
    datesBySlot.get(proposal.slot).add(proposal.record.fecha || proposal.record.fecha_inicio)
  }
  const used = new Set()
  // Cita futura del mismo tipo y paso que ya no aparece en la publicación.
  const missing = (proposal) => {
    const date = Date.parse(proposal.record.fecha || proposal.record.fecha_inicio)
    const [found] = [...history.events.values()]
      .filter((fact) => fact.s === proposal.slot && !fact.moved && !used.has(fact.e) && fact.d >= today && !datesBySlot.get(proposal.slot).has(fact.d) && (proposal.change || fact.c !== 'cancelacion'))
      .sort((a, b) => Math.abs(Date.parse(a.d) - date) - Math.abs(Date.parse(b.d) - date))
    if (found) used.add(found.e)
    return found
  }
  return group.map((proposal) => {
    const { record } = proposal
    const last = history.events.get(proposal.event)
    const same = last && !last.moved
    const previous = same ? last : missing(proposal)
    if (proposal.change) return previous ? { ...proposal, previous, reasons: [...proposal.reasons, `Antes constaba: ${when(previous)}`] } : proposal
    const tacit = (reason) => ({
      ...proposal,
      id: stableId('tacita-v1', proposal.event, last?.n || 0, record.hora, record.fecha_fin, previous?.e),
      change: 'rectificacion',
      previous,
      reasons: [...proposal.reasons, reason, 'La web ha cambiado el dato sin avisarlo: compáralo y actualiza el acto existente'],
    })
    if (!same) {
      if (previous) return tacit(`Posible cambio de fecha. Antes constaba: ${when(previous)}`)
      return last ? tacit('Vuelve a una fecha anunciada antes') : proposal
    }
    const newTime = record.hora && record.hora !== last.h
    const newEnd = record.fecha_fin && record.fecha_fin !== last.f
    if (!newTime && !newEnd) return { ...proposal, id: last.id }
    const completes = (!newTime || !last.h) && (!newEnd || !last.f)
    return tacit(`${completes ? 'Completa un dato que faltaba' : newTime ? 'Cambio de hora' : 'Cambio de fecha final'}. Antes constaba: ${when(last)}`)
  })
}

// Clasifica una propuesta con lo que dice el motor y lo ya propuesto antes.
export function classifyOutcome(proposal, engineItem, knownIds = new Set()) {
  if (knownIds.has(proposal.id)) return { outcome: 'duplicado', reason: 'Ya propuesta por el vigía en una ejecución anterior' }
  const matches = engineItem?.duplicates?.length ? engineItem.duplicates : []
  if (proposal.change === 'cancelacion' || proposal.change === 'rectificacion') {
    return {
      outcome: proposal.change,
      reason: matches.length ? `Acto existente: ${matches[0].label || matches[0]}` : proposal.previous ? '' : 'Sin acto existente localizado: compruébalo antes de actuar',
    }
  }
  const published = publishedTime(proposal, engineItem)
  if (published) return { outcome: 'rectificacion', reason: `En Hilo consta a las ${published} h y la fuente dice ${proposal.record.hora} h: compáralo. Acto existente: ${matches[0].label}` }
  if (engineItem?.status === 'duplicate') return { outcome: 'duplicado', reason: 'Ya está en Hilo' }
  // El motor ve un acto muy parecido (misma entidad y fecha, otro tipo o paso):
  // se puede revisar, pero no se incorpora por defecto.
  if (engineItem?.status === 'possible') return { outcome: 'nueva', possible: true, reason: `Posible duplicado: ${matches[0]?.label || matches[0] || 'acto parecido ya publicado'}` }
  return { outcome: 'nueva', reason: engineItem?.status === 'blocked' ? 'Bloqueada: falta resolver una entidad' : '' }
}

// El acto ya está en Hilo, pero a otra hora. Solo con un acto coincidente y una
// lectura de confianza alta; en cualquier otro caso sigue siendo un duplicado.
function publishedTime(proposal, engineItem) {
  if (engineItem?.status !== 'duplicate' || proposal.confidence !== 'alta' || !proposal.record?.hora) return ''
  if (engineItem.duplicates?.length !== 1) return ''
  const time = String(engineItem.duplicates[0].time || '').slice(0, 5)
  return time && time !== proposal.record.hora ? time : ''
}

// Documento del contrato con solo lo que merece revisión (sin duplicados),
// la confianza y la clase en cada registro, y la inclusión por defecto:
// una rectificación o cancelación nunca se incorpora como acto nuevo.
const doubtful = (entry) => entry.proposal.confidence === 'baja' || Boolean(entry.verdict.possible)

export function buildReviewDocument(baseDocument, group, outcomes) {
  const keep = []
  group.forEach((proposal, index) => {
    const verdict = outcomes[index]
    if (!verdict || verdict.outcome === 'duplicado') return
    const record = { ...baseDocument.registros[index], confianza: proposal.confidence }
    if (verdict.outcome !== 'nueva') record.cambio = verdict.outcome
    const notes = [record.notas, verdict.reason, ...(proposal.reasons || [])].filter(Boolean)
    record.notas = [...new Set(notes)].join(' · ').slice(0, 1200)
    keep.push({ record, proposal, verdict })
  })
  const document = { ...baseDocument, origen: WATCH_ORIGIN, registros: keep.map((entry) => entry.record) }
  const include = {}
  // Rectificaciones, cancelaciones y detecciones de confianza baja (el tipo
  // sale solo del cuerpo) se ven en la revisión, pero no se incorporan por defecto.
  keep.forEach((entry, index) => { if (entry.verdict.outcome !== 'nueva' || doubtful(entry)) include[index] = false })
  return {
    document,
    include,
    // Solo detecciones dudosas (confianza baja o posible duplicado), ninguna
    // rectificación ni cancelación: no merece una propuesta a revisión.
    onlyDoubtful: keep.length > 0 && keep.every((entry) => entry.verdict.outcome === 'nueva' && doubtful(entry)),
    proposalIds: keep.map((entry) => entry.proposal.id),
    outcomes: keep.map((entry) => entry.verdict.outcome),
    facts: keep.filter((entry) => entry.proposal.record).map((entry) => factOf(entry.proposal, entry.verdict.outcome)),
  }
}

// Texto canónico: el mismo documento produce siempre el mismo sha256, que es
// lo que la Ingesta estructurada usa para no preparar dos veces lo mismo.
export function canonicalText(document) {
  const sort = (value) => Array.isArray(value)
    ? value.map(sort)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sort(value[key])]))
      : value
  return JSON.stringify(sort(document), null, 2)
}

// Fila de document_imports idéntica a la de «Preparar revisión» del Panel,
// con la marca del vigía en analysis.vigia.
export function documentImportRow({ document, text, parsed, resolutions, include, proposalIds, outcomes, facts = [], runId, now = new Date(), contract, modelName }) {
  const sourceUrl = parsed.document.source.url || parsed.records.find((record) => record.sourceUrl)?.sourceUrl || null
  return {
    // Las mismas citas dan siempre el mismo id: dos ejecuciones a la vez no
    // pueden guardar la propuesta dos veces.
    id: uuidFrom('vigia-propuesta', ...[...proposalIds].sort()),
    target_entity_id: null,
    source_url: sourceUrl,
    source_title: `Vigía · ${parsed.document.source.publisher || parsed.document.source.title || sourceUrl}`.slice(0, 240),
    status: 'review',
    analysis_version: 1,
    model_name: modelName,
    content_sha256: sha256(text),
    created_by: null,
    analysis: {
      mode: 'structured',
      contract,
      format: 'json',
      no_ai: true,
      document: parsed.document,
      records: parsed.records,
      resolutions,
      input_text: text,
      input_chars: text.length,
      prepared_at: now.toISOString(),
      vigia: { version: WATCH_RUN_VERSION, run_id: runId, proposal_ids: proposalIds, outcomes, facts, source: document.fuente?.url || sourceUrl },
    },
    application_summary: Object.keys(include).length ? { review: { include, refs: {}, saved_at: now.toISOString(), saved_by: null } } : {},
  }
}

// Punto de control por web (unos 100 bytes cada una), dentro de la fila de
// audit_log de la ejecución; no hace falta tabla nueva.
// h huella de sus publicaciones · at día de la última lectura correcta · n
// publicaciones · t último intento · f fallos seguidos · s motivo si no se leyó.
// Si la huella no cambia, esa web no se vuelve a pasar por el motor.
export function sourceFingerprint(items = [], hashItem) {
  const hashes = items.map((item) => hashItem(item)).sort()
  return sha256(hashes.join('|')).slice(0, 16)
}

export function mergeCheckpoint(previous = {}, updates = {}, validOrigins = null) {
  const next = { ...(previous || {}), ...updates }
  if (!validOrigins) return next
  return Object.fromEntries(Object.entries(next).filter(([origin]) => validOrigins.has(origin)))
}

// Rotación por antigüedad: primero las webs nunca intentadas y después las que
// llevan más tiempo sin intentarse. No depende de la posición en la lista, así
// que las altas y bajas del censo no hacen saltar ninguna. Un fallo reciente
// (hasta dos seguidos) se reintenta en el lote siguiente, en pocas plazas y al
// final; si persiste, espera su turno como las demás.
export const RETRY_SLOTS = 4
export const RETRY_MAX_FAILURES = 2

const lastTry = (entry) => entry?.t || entry?.at || ''

export function pickBatch(sources, checkpoint = {}, { perRun = WATCH_LIMITS.sourcesPerRun, onlyFailed = false } = {}) {
  const entry = (source) => checkpoint?.[source.origin]
  const byAge = [...sources].sort((a, b) => lastTry(entry(a)).localeCompare(lastTry(entry(b))) || a.origin.localeCompare(b.origin))
  if (onlyFailed) return byAge.filter((source) => entry(source)?.f).slice(0, perRun)
  const retries = byAge.filter((source) => entry(source)?.f && entry(source).f <= RETRY_MAX_FAILURES).slice(0, Math.min(RETRY_SLOTS, Math.floor(perRun / 2)))
  const regular = byAge.filter((source) => !retries.includes(source)).slice(0, perRun - retries.length)
  return [...regular, ...retries]
}

// Nueva entrada del punto de control. Un fallo conserva la última lectura buena.
export function sourceEntry(previous = {}, { fingerprint, items, failure, manual, today, tried }) {
  const { h, at, n } = previous || {}
  const last = h ? { h, at, n } : {}
  if (failure) return { ...last, t: tried, f: (previous?.f || 0) + 1, s: String(failure) }
  if (manual) return { ...last, t: tried, s: manual }
  return { h: fingerprint, at: today, n: items, t: tried }
}

// Estado del censo para el Panel.
export const SOURCE_STALE_DAYS = 14

export function sourceCoverage(sources, checkpoint = {}, { today, staleDays = SOURCE_STALE_DAYS } = {}) {
  const limit = new Date(Date.parse(today) - staleDays * 86400000).toISOString().slice(0, 10)
  const counts = { total: sources.length, revisada: 0, fallida: 0, atrasada: 0, pendiente: 0, manual: 0 }
  const list = sources.map((source) => {
    const entry = checkpoint?.[source.origin]
    const state = !entry ? 'pendiente' : entry.f ? 'fallida' : entry.s ? 'manual' : entry.at < limit ? 'atrasada' : 'revisada'
    counts[state]++
    return { origin: source.origin, owner: source.owner?.name || '', state, lastOk: entry?.at || null, lastTry: lastTry(entry) || null, failures: entry?.f || 0, reason: entry?.s || '' }
  })
  return { counts, list }
}

// Resumen que se guarda en audit_log.changed_fields (object_type automation_run).
export function runSummary({ dryRun, startedAt, finishedAt = Date.now(), sourcesTotal, read, counts, outcomes, documents, skippedDocuments, errors, fetchStats, supabaseRequests = null, deferred = 0, checkpoint }) {
  const tally = Object.fromEntries(OUTCOMES.map((key) => [key, outcomes.filter((entry) => entry === key).length]))
  return {
    job: WATCH_JOB,
    version: WATCH_RUN_VERSION,
    dryRun: Boolean(dryRun),
    durationMs: finishedAt - startedAt,
    sources: {
      total: sourcesTotal,
      reviewed: read.length,
      deferred,
      ok: read.filter((source) => source.status === 'ok').length,
      withoutChannel: read.filter((source) => source.status === 'sin canal público legible').length,
      unreachable: read.filter((source) => source.status.startsWith('inaccesible')).map((source) => ({ origin: source.origin, status: source.httpStatus || source.status })),
      robots: read.filter((source) => source.status === 'excluida por robots.txt').length,
    },
    items: counts,
    proposals: tally,
    documents,
    skippedDocuments,
    errors,
    requests: { web: fetchStats?.requests || 0, bytes: fetchStats?.bytes || 0, supabase: supabaseRequests },
    checkpoint,
  }
}

export function runSummaryLine(summary) {
  const p = summary.proposals
  return `Vigía de fuentes${summary.dryRun ? ' (simulación)' : ''}: ${summary.sources.reviewed} webs (${summary.items.sourcesChanged} con cambios), ${summary.items.items} publicaciones · ${p.nueva} nuevas, ${p.rectificacion} rectificaciones, ${p.cancelacion} cancelaciones, ${p.duplicado} duplicadas${summary.items?.doubtful ? `, ${summary.items.doubtful} dudosas sin proponer` : ''} · ${summary.documents.length} propuestas a revisión${summary.errors.length ? ` · ${summary.errors.length} errores` : ''}`
}
