// HC-AUTOMATION-02 · Una ejecución completa del vigía de fuentes.
//
// La usan la ruta programada (app/api/cron/source-watch, con la base real) y la
// simulación de dos ejecuciones seguidas (scripts/source-watch/cycle.mjs, con un
// almacén en memoria). Lo que se escribe pasa siempre por `store`, así que la
// misma lógica se prueba sin tocar la base.
//
// store = {
//   loadCheckpoint()            → { cursor, checkpoint }   (última ejecución real)
//   knownProposalIds()          → Set de propuestas ya enviadas a revisión
//   documentExists(sha256)      → true si ese documento ya se preparó (cualquier estado)
//   insertDocumentImport(row)   → id
//   insertAudit(rows)           → void
// }

import { parseStructuredIngest } from '../ingest/structured/contract.js'
import { contentHash, extractProposals, toIngestDocument } from './extract.js'
import { createFetcher, loadWatchSources, readSources, reviewGroup } from './run.js'
import {
  WATCH_JOB,
  WATCH_LIMITS,
  buildReviewDocument,
  canonicalText,
  classifyOutcome,
  documentImportRow,
  mergeCheckpoint,
  pickSources,
  runSummary,
  runSummaryLine,
  sha256,
  sourceFingerprint,
} from './circuit.js'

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
  limits = WATCH_LIMITS,
  fetcher = createFetcher(),
  runId = `${WATCH_JOB}:${now.toISOString()}`,
  supabaseRequests = () => null,
  // HC-AUTOMATION-03: quién lo lanza. Desde el Panel, la persona (sus propuestas
  // quedan a su nombre); desde el cron, la automatización.
  actor = { label: 'Automatización · Vigía de fuentes', userId: null },
  trigger = 'cron',
}) {
  const startedAt = Date.now()
  const deadline = startedAt + limits.timeBudgetMs
  const errors = []

  const sources = await loadWatchSources(client)
  const { cursor, checkpoint } = await store.loadCheckpoint()
  const { batch } = pickSources(sources, cursor, limits.sourcesPerRun)
  const read = await readSources(batch, { get: fetcher.get, today, deadline })
  const nextCursor = sources.length ? ((Number(cursor) || 0) + read.length) % sources.length : 0

  const known = await store.knownProposalIds()
  const checkpointUpdates = {}
  const counts = { items: 0, sourcesChanged: 0, sourcesUnchanged: 0, withoutAct: 0, doubtful: 0 }
  const outcomes = []
  const documents = []
  let skippedDocuments = 0

  for (const source of read) {
    if (source.status !== 'ok') continue
    counts.items += source.items.length
    const fingerprint = sourceFingerprint(source.items, contentHash)
    if (!force && checkpoint?.[source.origin]?.h === fingerprint) {
      counts.sourcesUnchanged++
      continue
    }
    counts.sourcesChanged++
    const proposals = source.items.flatMap((item) => extractProposals(item, source.owner, { today }).map((proposal) => ({ ...proposal, origin: source.origin })))
    const group = proposals.filter((proposal) => proposal.record)
    counts.withoutAct += proposals.length - group.length
    if (!group.length) {
      checkpointUpdates[source.origin] = { h: fingerprint, at: today, n: source.items.length }
      continue
    }
    if (Date.now() > deadline) {
      errors.push(`${source.origin}: sin tiempo para revisarla; queda para la siguiente ejecución`)
      continue
    }

    const reviewed = await reviewGroup(client, source.origin, group, engine)
    if (reviewed.error) {
      // Sin punto de control: se reintenta en la siguiente vuelta.
      errors.push(`${source.origin}: ${reviewed.error}`)
      continue
    }
    const items = new Map(reviewed.review.preview.items.map((item) => [item.index, item]))
    const verdicts = group.map((proposal, index) => classifyOutcome(proposal, items.get(index), known))
    outcomes.push(...verdicts.map((verdict) => verdict.outcome))

    const built = buildReviewDocument(toIngestDocument(group), group, verdicts)
    if (built.onlyDoubtful) {
      // Todo lo detectado es dudoso: se cuenta, pero no se abre una propuesta.
      counts.doubtful += built.document.registros.length
    } else if (built.document.registros.length) {
      const text = canonicalText(built.document)
      const sha = sha256(text)
      if (await store.documentExists(sha)) {
        skippedDocuments++
      } else if (documents.length >= limits.maxDocumentsPerRun) {
        errors.push(`${source.origin}: límite de ${limits.maxDocumentsPerRun} propuestas por ejecución; queda para la siguiente`)
        continue
      } else {
        const parsed = parseStructuredIngest(text)
        if (parsed.errors.length) {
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
          runId,
          now,
          contract,
          modelName,
        })
        row.created_by = actor.userId || null
        const id = dryRun ? null : await store.insertDocumentImport(row)
        documents.push({ id, origin: source.origin, owner: source.owner.name, sha: sha.slice(0, 16), records: built.document.registros.length, outcomes: built.outcomes, proposalIds: built.proposalIds })
        for (const proposalId of built.proposalIds) known.add(proposalId)
      }
    }
    checkpointUpdates[source.origin] = { h: fingerprint, at: today, n: source.items.length }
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
    cursor: Number(cursor) || 0,
    nextCursor,
    checkpoint: mergeCheckpoint(checkpoint, checkpointUpdates, validOrigins),
  })
  summary.trigger = trigger
  summary.actor = actor.label

  if (!dryRun) {
    await store.insertAudit([
      ...documents.map((entry) => ({
        actor_user_id: actor.userId || null,
        actor_label: actor.label,
        action_type: 'create',
        object_type: 'document_import',
        object_id: entry.id,
        summary: `Vigía: ${entry.records} ${entry.records === 1 ? 'propuesta' : 'propuestas'} de ${entry.owner} a revisión (sin publicar)`,
        changed_fields: { origin: 'vigia', source: entry.origin, outcomes: entry.outcomes, proposal_ids: entry.proposalIds, run_id: runId },
      })),
      {
        actor_user_id: actor.userId || null,
        actor_label: actor.label,
        action_type: 'create',
        object_type: 'automation_run',
        summary: runSummaryLine(summary),
        changed_fields: summary,
      },
    ])
  }
  return summary
}

// Almacén sobre Supabase (cliente con la clave secreta, solo en el servidor).
export function supabaseWatchStore(supabase, { modelName, knownDays = 400 } = {}) {
  const must = (result, label) => {
    if (result.error) throw new Error(`${label}: ${result.error.message}`)
    return result.data
  }
  return {
    async loadCheckpoint() {
      const rows = must(await supabase
        .from('audit_log')
        .select('changed_fields')
        .eq('object_type', 'automation_run')
        .eq('changed_fields->>job', WATCH_JOB)
        .eq('changed_fields->>dryRun', 'false')
        .is('changed_fields->failed', null)
        .order('created_at', { ascending: false })
        .limit(1), 'No se pudo leer el punto de control')
      const last = rows?.[0]?.changed_fields || {}
      return { cursor: Number(last.nextCursor) || 0, checkpoint: last.checkpoint || {} }
    },
    async knownProposalIds() {
      const since = new Date(Date.now() - knownDays * 86400000).toISOString()
      const rows = must(await supabase
        .from('document_imports')
        .select('ids:analysis->vigia->proposal_ids')
        .eq('model_name', modelName)
        .eq('analysis->document->>origin', 'vigia')
        .gte('created_at', since)
        .limit(2000), 'No se pudieron leer las propuestas anteriores del vigía')
      return new Set((rows || []).flatMap((row) => (Array.isArray(row.ids) ? row.ids : [])))
    },
    async documentExists(sha) {
      const rows = must(await supabase.from('document_imports').select('id').eq('model_name', modelName).eq('content_sha256', sha).limit(1), 'No se pudo comprobar el documento')
      return Boolean(rows?.length)
    },
    async insertDocumentImport(row) {
      return must(await supabase.from('document_imports').insert(row).select('id').single(), 'No se pudo guardar la propuesta').id
    },
    async insertAudit(rows) {
      const { error } = await supabase.from('audit_log').insert(rows)
      if (error) console.error('[Hilo Cofrade] No se pudo registrar la ejecución del vigía', error)
    },
  }
}

// Almacén en memoria para la simulación y las pruebas.
export function memoryWatchStore() {
  const state = { documents: [], audit: [] }
  return {
    state,
    async loadCheckpoint() {
      const last = [...state.audit].reverse().find((row) => row.object_type === 'automation_run' && row.changed_fields?.job === WATCH_JOB && !row.changed_fields.dryRun && !row.changed_fields.failed)
      return { cursor: Number(last?.changed_fields?.nextCursor) || 0, checkpoint: last?.changed_fields?.checkpoint || {} }
    },
    async knownProposalIds() {
      return new Set(state.documents.flatMap((row) => row.analysis?.vigia?.proposal_ids || []))
    },
    async documentExists(sha) {
      return state.documents.some((row) => row.content_sha256 === sha)
    },
    async insertDocumentImport(row) {
      const id = `doc-${state.documents.length + 1}`
      state.documents.push({ ...row, id })
      return id
    },
    async insertAudit(rows) {
      state.audit.push(...rows)
    },
  }
}
