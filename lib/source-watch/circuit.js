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

export const WATCH_JOB = 'source-watch'
export const WATCH_ORIGIN = 'vigia'
export const WATCH_RUN_VERSION = 1
export const OUTCOMES = ['nueva', 'rectificacion', 'cancelacion', 'duplicado']

// Límites por ejecución (Vercel corta a los 60 s; el resto, en la siguiente).
export const WATCH_LIMITS = Object.freeze({
  sourcesPerRun: 16,
  timeBudgetMs: 45_000,
  maxDocumentsPerRun: 12,
})

export function watchEnabled(env = process.env) {
  // Al revés que la purga: apagado salvo que se encienda expresamente.
  return String(env.SOURCE_WATCH_ENABLED || '').toLowerCase() === 'true'
}

export function sha256(text) {
  return createHash('sha256').update(String(text)).digest('hex')
}

// Clasifica una propuesta con lo que dice el motor y lo ya propuesto antes.
export function classifyOutcome(proposal, engineItem, knownIds = new Set()) {
  if (knownIds.has(proposal.id)) return { outcome: 'duplicado', reason: 'Ya propuesta por el vigía en una ejecución anterior' }
  const matches = engineItem?.duplicates?.length ? engineItem.duplicates : []
  if (proposal.change === 'cancelacion' || proposal.change === 'rectificacion') {
    return {
      outcome: proposal.change,
      reason: matches.length ? `Acto existente: ${matches[0].label || matches[0]}` : 'Sin acto existente localizado: compruébalo antes de actuar',
    }
  }
  if (engineItem?.status === 'duplicate') return { outcome: 'duplicado', reason: 'Ya está en Hilo' }
  // El motor ve un acto muy parecido (misma entidad y fecha, otro tipo o paso):
  // se puede revisar, pero no se incorpora por defecto.
  if (engineItem?.status === 'possible') return { outcome: 'nueva', possible: true, reason: `Posible duplicado: ${matches[0]?.label || matches[0] || 'acto parecido ya publicado'}` }
  return { outcome: 'nueva', reason: engineItem?.status === 'blocked' ? 'Bloqueada: falta resolver una entidad' : '' }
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
export function documentImportRow({ document, text, parsed, resolutions, include, proposalIds, outcomes, runId, now = new Date(), contract, modelName }) {
  const sourceUrl = parsed.document.source.url || parsed.records.find((record) => record.sourceUrl)?.sourceUrl || null
  return {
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
      vigia: { version: WATCH_RUN_VERSION, run_id: runId, proposal_ids: proposalIds, outcomes, source: document.fuente?.url || sourceUrl },
    },
    application_summary: Object.keys(include).length ? { review: { include, refs: {}, saved_at: now.toISOString(), saved_by: null } } : {},
  }
}

// Punto de control por web (unos 60 bytes cada una, ~3 KB en total): huella del
// conjunto de publicaciones leídas. Si no cambia, esa web no se vuelve a pasar
// por el motor. Se guarda en la fila de audit_log de la ejecución, junto con el
// cursor de rotación; no hace falta tabla nueva.
export function sourceFingerprint(items = [], hashItem) {
  const hashes = items.map((item) => hashItem(item)).sort()
  return sha256(hashes.join('|')).slice(0, 16)
}

export function mergeCheckpoint(previous = {}, updates = {}, validOrigins = null) {
  const next = { ...(previous || {}), ...updates }
  if (!validOrigins) return next
  return Object.fromEntries(Object.entries(next).filter(([origin]) => validOrigins.has(origin)))
}

export function pickSources(sources, cursor = 0, perRun = WATCH_LIMITS.sourcesPerRun) {
  if (!sources.length) return { batch: [], nextCursor: 0 }
  const start = ((Number(cursor) || 0) % sources.length + sources.length) % sources.length
  const batch = []
  for (let offset = 0; offset < Math.min(perRun, sources.length); offset++) batch.push(sources[(start + offset) % sources.length])
  return { batch, nextCursor: (start + batch.length) % sources.length }
}

// Resumen que se guarda en audit_log.changed_fields (object_type automation_run).
export function runSummary({ dryRun, startedAt, finishedAt = Date.now(), sourcesTotal, read, counts, outcomes, documents, skippedDocuments, errors, fetchStats, supabaseRequests = null, cursor, nextCursor, checkpoint }) {
  const tally = Object.fromEntries(OUTCOMES.map((key) => [key, outcomes.filter((entry) => entry === key).length]))
  return {
    job: WATCH_JOB,
    version: WATCH_RUN_VERSION,
    dryRun: Boolean(dryRun),
    durationMs: finishedAt - startedAt,
    sources: {
      total: sourcesTotal,
      reviewed: read.length,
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
    cursor,
    nextCursor,
    checkpoint,
  }
}

export function runSummaryLine(summary) {
  const p = summary.proposals
  return `Vigía de fuentes${summary.dryRun ? ' (simulación)' : ''}: ${summary.sources.reviewed} webs (${summary.items.sourcesChanged} con cambios), ${summary.items.items} publicaciones · ${p.nueva} nuevas, ${p.rectificacion} rectificaciones, ${p.cancelacion} cancelaciones, ${p.duplicado} duplicadas${summary.items?.doubtful ? `, ${summary.items.doubtful} dudosas sin proponer` : ''} · ${summary.documents.length} propuestas a revisión${summary.errors.length ? ` · ${summary.errors.length} errores` : ''}`
}
