// HC-AUTOMATION-02 · Una ejecución completa del vigía de fuentes.
//
// La usan la ruta programada (app/api/cron/source-watch, con la base real) y la
// simulación de dos ejecuciones seguidas (scripts/source-watch/cycle.mjs, con un
// almacén en memoria). Lo que se escribe pasa siempre por `store`, así que la
// misma lógica se prueba sin tocar la base.
//
// store = {
//   isPaused()                  → true si el vigía está en pausa desde el Panel
//   loadCheckpoint()            → { runId, checkpoint }    (última ejecución real)
//   loadHistory()               → { ids, events }          (lo ya enviado a revisión)
//   insertDocumentImport(row)   → id, o null si otra ejecución ya lo guardó
//   insertAudit(rows)           → false si otra ejecución cerró antes la suya
// }

import { randomUUID } from 'node:crypto'
import { parseStructuredIngest } from '../ingest/structured/contract.js'
import { selectAllRows, selectRowsByIds } from '../supabase/query-all.js'
import { contentHash, extractProposals, noticeOf, toIngestDocument } from './extract.js'
import { createFetcher, loadWatchSources, readSources, reviewGroup } from './run.js'
import {
  WATCH_JOB,
  WATCH_LIMITS,
  buildHistory,
  buildReviewDocument,
  canonicalText,
  classifyOutcome,
  compareWithHistory,
  documentImportRow,
  factsFromRecords,
  mergeCheckpoint,
  pickBatch,
  runSummary,
  runSummaryLine,
  sha256,
  sourceEntry,
  sourceFingerprint,
  uuidFrom,
} from './circuit.js'

const CLOSE_ATTEMPTS = 5
// Avisos que se guardan por ejecución; el resto sale en la siguiente.
const MAX_NOTICES = 40
const DUPLICATE_KEY = '23505'
export const WATCH_CONTROL = 'automation_control'

export async function runSourceWatch({
  client,
  store,
  engine,
  contract,
  modelName,
  today = new Date().toISOString().slice(0, 10),
  now = new Date(),
  dryRun = true,
  force = false,
  onlyFailed = false,
  // Programado: no relee webs recién leídas. A mano: completa el lote.
  skipFresh = false,
  limits = WATCH_LIMITS,
  fetcher = createFetcher(),
  runId = `${WATCH_JOB}:${now.toISOString()}`,
  supabaseRequests = () => null,
  // HC-AUTOMATION-03: quién lo lanza. Desde el Panel, la persona (sus propuestas
  // quedan a su nombre); desde el cron, la automatización.
  actor = { label: 'Automatización · Vigía de fuentes', userId: null },
  trigger = 'cron',
}) {
  if (!dryRun && await store.isPaused()) {
    throw Object.assign(new Error('El vigía está en pausa. Reanúdalo en Panel → Automatizaciones.'), { code: 'watch-paused' })
  }
  const startedAt = Date.now()
  const deadline = startedAt + limits.timeBudgetMs
  const errors = []

  const sources = await loadWatchSources(client)
  let { runId: previousRun, checkpoint } = await store.loadCheckpoint()
  let hot = new Set()
  try {
    hot = await engine.loadUpcomingOwners?.(client, today) || hot
  } catch (cause) {
    // Solo sirve para adelantar webs: sin ello, la rotación normal.
    errors.push(`Sin prioridades por acto próximo: ${cause instanceof Error ? cause.message : cause}`)
  }
  const batch = pickBatch(sources, checkpoint, { perRun: limits.sourcesPerRun, onlyFailed, hot, now, skipFresh })
  const read = await readSources(batch, { get: fetcher.get, today, deadline: startedAt + limits.timeBudgetMs * (limits.readShare || WATCH_LIMITS.readShare) })

  const history = await store.loadHistory()
  // Lo que espera revisión por otra vía (Ingesta, lotes, Colabora).
  const pending = await engine.loadPendingActs?.(client, { today }) || []
  const known = history.ids
  const tried = now.toISOString()
  const checkpointUpdates = {}
  const counts = { items: 0, sourcesChanged: 0, sourcesUnchanged: 0, withoutAct: 0, doubtful: 0, pending: 0 }
  const outcomes = []
  const documents = []
  const notices = []
  let skippedDocuments = 0

  for (const source of read) {
    let seenNotices
    const mark = (result) => { checkpointUpdates[source.origin] = sourceEntry(checkpoint[source.origin], { ...result, notices: seenNotices, today, tried }) }
    if (source.status !== 'ok') {
      // Una web que ya se leía no se queda sin canal: suele ser un bloqueo o una
      // página de mantenimiento. Cuenta como fallo y se reintenta.
      const lost = source.status.startsWith('sin canal') && checkpoint?.[source.origin]?.h
      mark(lost ? { failure: 'sin canal' } : source.status.startsWith('inaccesible') ? { failure: source.httpStatus || 'error' } : { manual: source.status.includes('robots') ? 'robots' : 'sin canal' })
      continue
    }
    counts.items += source.items.length
    const fingerprint = sourceFingerprint(source.items, contentHash)
    if (!force && checkpoint?.[source.origin]?.h === fingerprint) {
      counts.sourcesUnchanged++
      mark({ fingerprint, items: source.items.length })
      continue
    }
    counts.sourcesChanged++
    const told = new Set(checkpoint?.[source.origin]?.v || [])
    const current = source.items.map((item) => noticeOf(item, source.owner, today)).filter(Boolean)
    const fresh = current.filter((notice) => !told.has(notice.i)).slice(0, Math.max(0, MAX_NOTICES - notices.length))
    notices.push(...fresh)
    seenNotices = current.filter((notice) => told.has(notice.i) || fresh.includes(notice)).map((notice) => notice.i)
    const proposals = source.items.flatMap((item) => extractProposals(item, source.owner, { today }).map((proposal) => ({ ...proposal, origin: source.origin })))
    const group = compareWithHistory(proposals.filter((proposal) => proposal.record), history, today)
    counts.withoutAct += proposals.length - group.length
    if (!group.length) {
      mark({ fingerprint, items: source.items.length })
      continue
    }
    if (Date.now() > deadline) {
      errors.push(`${source.origin}: sin tiempo para revisarla; queda para la siguiente ejecución`)
      continue
    }

    const reviewed = await reviewGroup(client, source.origin, group, engine, { pending })
    if (reviewed.error) {
      // Conserva la huella anterior: se reintenta en el lote siguiente.
      mark({ failure: 'motor' })
      errors.push(`${source.origin}: ${reviewed.error}`)
      continue
    }
    const items = new Map(reviewed.review.preview.items.map((item) => [item.index, item]))
    const verdicts = group.map((proposal, index) => classifyOutcome(proposal, items.get(index), known))
    outcomes.push(...verdicts.map((verdict) => verdict.outcome))
    const waiting = verdicts.filter((verdict) => verdict.pending).length
    counts.pending += waiting

    const built = buildReviewDocument(toIngestDocument(group), group, verdicts)
    if (built.onlyDoubtful) {
      // Todo lo detectado es dudoso: se cuenta, pero no se abre una propuesta.
      counts.doubtful += built.document.registros.length
    } else if (built.document.registros.length) {
      const text = canonicalText(built.document)
      const sha = sha256(text)
      if (documents.length >= limits.maxDocumentsPerRun) {
        errors.push(`${source.origin}: límite de ${limits.maxDocumentsPerRun} propuestas por ejecución; queda para la siguiente`)
        continue
      } else {
        const parsed = parseStructuredIngest(text)
        if (parsed.errors.length) {
          mark({ failure: 'contrato' })
          errors.push(`${source.origin}: ${parsed.errors.join(' · ')}`)
          continue
        }
        const row = documentImportRow({
          document: built.document,
          text,
          parsed,
          resolutions: reviewed.resolutions,
          include: built.include,
          proposalIds: built.proposalIds,
          outcomes: built.outcomes,
          facts: built.facts,
          changes: built.changes,
          runId,
          now,
          contract,
          modelName,
        })
        row.created_by = actor.userId || null
        const id = dryRun ? null : await store.insertDocumentImport(row)
        for (const proposalId of built.proposalIds) known.add(proposalId)
        // Otra ejecución simultánea la guardó antes.
        if (!dryRun && !id) skippedDocuments++
        else documents.push({ id, origin: source.origin, owner: source.owner.name, sha: sha.slice(0, 16), records: built.document.registros.length, outcomes: built.outcomes, proposalIds: built.proposalIds })
      }
    }
    // Con algo pendiente por otra vía no se da por vista: si allí se descarta, el
    // vigía lo propone en la vuelta siguiente.
    mark({ fingerprint: waiting ? 'pendiente' : fingerprint, items: source.items.length })
  }

  const validOrigins = new Set(sources.map((source) => source.origin))
  const summary = runSummary({
    dryRun,
    startedAt,
    sourcesTotal: sources.length,
    read,
    counts,
    outcomes,
    documents,
    skippedDocuments,
    errors,
    fetchStats: fetcher.stats,
    supabaseRequests: supabaseRequests(),
    deferred: batch.length - read.length,
    notices,
    checkpoint: mergeCheckpoint(checkpoint, checkpointUpdates, validOrigins),
  })
  summary.trigger = trigger
  summary.actor = actor.label

  if (dryRun) return summary

  // El id de la fila es «la ejecución que sigue a previousRun»: solo una puede
  // serlo. Si otra ejecución cerró antes, se suma lo revisado aquí a su punto de
  // control y se vuelve a intentar; no se pisa ni se pierde nada.
  for (let attempt = 0; attempt < CLOSE_ATTEMPTS; attempt++) {
    const rows = [
      ...documents.map((entry) => ({
        id: randomUUID(),
        actor_user_id: actor.userId || null,
        actor_label: actor.label,
        action_type: 'create',
        object_type: 'document_import',
        object_id: entry.id,
        summary: `Vigía: ${entry.records} ${entry.records === 1 ? 'propuesta' : 'propuestas'} de ${entry.owner} a revisión (sin publicar)`,
        changed_fields: { origin: 'vigia', source: entry.origin, outcomes: entry.outcomes, proposal_ids: entry.proposalIds, run_id: runId },
      })),
      {
        id: uuidFrom('vigia-ejecucion', previousRun || 'inicio'),
        actor_user_id: actor.userId || null,
        actor_label: actor.label,
        action_type: 'create',
        object_type: 'automation_run',
        summary: runSummaryLine(summary),
        changed_fields: summary,
      },
    ]
    if (await store.insertAudit(rows)) return summary
    ;({ runId: previousRun, checkpoint } = await store.loadCheckpoint())
    summary.checkpoint = mergeCheckpoint(checkpoint, checkpointUpdates, validOrigins)
  }
  throw new Error('No se pudo cerrar la ejecución: coincidió con otras. Sus propuestas están guardadas y no se repetirán.')
}

// Cuenta las consultas a Supabase de una ejecución (una por página leída).
export function countQueries(client) {
  let count = 0
  const counted = new Proxy(client, {
    get(target, key) {
      const value = Reflect.get(target, key, target)
      if (typeof value !== 'function') return value
      return (...args) => { if (key === 'from' || key === 'rpc') count++; return value.apply(target, args) }
    },
  })
  return { client: counted, count: () => count }
}

// Almacén sobre Supabase (cliente con la clave secreta, solo en el servidor).
export function supabaseWatchStore(supabase, { modelName, knownDays = 400 } = {}) {
  const must = (result, label) => {
    if (result.error) throw new Error(`${label}: ${result.error.message}`)
    return result.data
  }
  return {
    async isPaused() {
      const rows = must(await supabase
        .from('audit_log')
        .select('paused:changed_fields->paused')
        .eq('object_type', WATCH_CONTROL)
        .eq('changed_fields->>job', WATCH_JOB)
        .order('created_at', { ascending: false })
        .limit(1), 'No se pudo comprobar si el vigía está en pausa')
      return rows?.[0]?.paused === true
    },
    async loadCheckpoint() {
      const rows = must(await supabase
        .from('audit_log')
        .select('id, checkpoint:changed_fields->checkpoint')
        .eq('object_type', 'automation_run')
        .eq('changed_fields->>job', WATCH_JOB)
        .eq('changed_fields->>dryRun', 'false')
        .is('changed_fields->failed', null)
        .order('created_at', { ascending: false })
        .limit(1), 'No se pudo leer el punto de control')
      return { runId: rows?.[0]?.id || null, checkpoint: rows?.[0]?.checkpoint || {} }
    },
    async loadHistory() {
      const since = new Date(Date.now() - knownDays * 86400000).toISOString()
      const rows = must(await selectAllRows(() => supabase
        .from('document_imports')
        .select('id, ids:analysis->vigia->proposal_ids, facts:analysis->vigia->facts')
        .eq('model_name', modelName)
        .eq('analysis->document->>origin', 'vigia')
        .gte('created_at', since)
        .order('created_at')), 'No se pudieron leer las propuestas anteriores del vigía')
      // Las anteriores a esta versión no llevan el resumen: se leen sus registros.
      const legacy = rows.filter((row) => !row.facts).map((row) => row.id)
      if (legacy.length) {
        const old = must(await selectRowsByIds(legacy, (batch) => supabase.from('document_imports').select('id, records:analysis->records').in('id', batch)), 'No se pudieron leer las citas anteriores del vigía')
        const records = new Map(old.map((row) => [row.id, row.records]))
        for (const row of rows) if (!row.facts) row.facts = factsFromRecords(row.ids || [], records.get(row.id) || [])
      }
      return buildHistory(rows)
    },
    async insertDocumentImport(row) {
      const result = await supabase.from('document_imports').insert(row).select('id').single()
      if (result.error?.code === DUPLICATE_KEY) return null
      return must(result, 'No se pudo guardar la propuesta').id
    },
    async insertAudit(rows) {
      const { error } = await supabase.from('audit_log').insert(rows)
      if (error?.code === DUPLICATE_KEY) return false
      // Sin esta fila se pierde el punto de control: no puede pasar en silencio.
      if (error) throw new Error(`No se pudo registrar la ejecución del vigía: ${error.message}`)
      return true
    },
  }
}

// Almacén en memoria para la simulación y las pruebas.
export function memoryWatchStore() {
  const state = { documents: [], audit: [] }
  return {
    state,
    async isPaused() {
      return state.audit.findLast((row) => row.object_type === WATCH_CONTROL)?.changed_fields.paused === true
    },
    async loadCheckpoint() {
      const last = state.audit.findLast((row) => row.object_type === 'automation_run' && row.changed_fields?.job === WATCH_JOB && !row.changed_fields.dryRun && !row.changed_fields.failed)
      return { runId: last?.id || null, checkpoint: last?.changed_fields?.checkpoint || {} }
    },
    async loadHistory() {
      return buildHistory(state.documents.map((row) => ({ ids: row.analysis?.vigia?.proposal_ids, facts: row.analysis?.vigia?.facts })))
    },
    async knownProposalIds() {
      return (await this.loadHistory()).ids
    },
    async insertDocumentImport(row) {
      if (state.documents.some((document) => document.id === row.id)) return null
      state.documents.push(row)
      return row.id
    },
    async insertAudit(rows) {
      if (rows.some((row) => state.audit.some((entry) => entry.id && entry.id === row.id))) return false
      state.audit.push(...structuredClone(rows))
      return true
    },
  }
}
