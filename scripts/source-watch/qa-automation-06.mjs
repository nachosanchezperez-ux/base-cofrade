#!/usr/bin/env node
// HC-AUTOMATION-06 · Certificación con datos reales, en solo lectura (rama temporal, no se fusiona).
// Parte del estado REAL de producción (cursor 16, punto de control y propuesta de Jesús Despojado aplicada).
//   P0 · Jesús Despojado: relectura forzada (a) solo contra lo publicado y (b) con las propuestas reales.
//   R1 · «Simular» siguiente (cursor 16)   R2 · «Ejecutar» siguiente (16→32, a memoria)
//   R3 · «Ejecutar» (32→0, a memoria)      R4 · «Ejecutar» (0→16, vuelta cerrada)
//   R5 · repetición forzada de las 48 con todo lo anterior (idempotencia: 0 documentos)
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const today = new Date().toISOString().slice(0, 10)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) { console.error('Faltan las variables públicas de Supabase'); process.exit(2) }
const supabaseHost = new URL(url).host
const calls = { supabase: 0 }
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const target = new URL(typeof input === 'string' ? input : input.url)
  if (target.host === supabaseHost) {
    calls.supabase++
    const method = (init?.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') throw new Error(`Escritura bloqueada: ${method} ${target.pathname}`)
  }
  return originalFetch(input, init)
}

const { createClient } = await import('@supabase/supabase-js')
const { resolveStructuredReferences, computeStructuredReview } = await import('@/lib/panel/structured-ingestion')
const { INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME, parseStructuredIngest } = await import('@/lib/ingest/structured/contract')
const { runSourceWatch, memoryWatchStore } = await import('@/lib/source-watch/cycle')
const { createFetcher, loadWatchSources, readSource, reviewGroup } = await import('@/lib/source-watch/run')
const { WATCH_LIMITS, classifyOutcome } = await import('@/lib/source-watch/circuit')
const { extractProposals } = await import('@/lib/source-watch/extract')

const seed = JSON.parse(await readFile(new URL('./qa-automation-06-seed.json', import.meta.url), 'utf8'))
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const engine = { resolveStructuredReferences, computeStructuredReview }
const base = { client, engine, contract: INGEST_CONTRACT_ID, modelName: STRUCTURED_MODEL_NAME, today }
const report = { today, runs: [], despojado: {}, proposals: [] }

const sources = await loadWatchSources(client)
report.sources = sources.length

// P0 · Jesús Despojado
{
  const source = sources.find((entry) => entry.origin === 'https://jesusdespojado.org')
  const before = calls.supabase
  const read = await readSource(source, { get: createFetcher().get, today })
  const group = read.items.flatMap((item) => extractProposals(item, source.owner, { today })).filter((p) => p.record)
  const reviewed = group.length ? await reviewGroup(client, source.origin, group, engine) : { review: { preview: { items: [] } } }
  const items = new Map((reviewed.review?.preview?.items || []).map((item) => [item.index, item]))
  const stored = new Set(seed.document.analysis.vigia.proposal_ids)
  const onlyPublished = group.map((p, i) => classifyOutcome(p, items.get(i), new Set()))
  const withProposals = group.map((p, i) => classifyOutcome(p, items.get(i), stored))
  report.despojado = {
    channel: read.channel || read.status, items: read.items.length, proposals: group.length,
    sameIds: group.filter((p) => stored.has(p.id)).length,
    onlyPublished: onlyPublished.map((v) => `${v.outcome}${v.reason ? ' · ' + v.reason : ''}`),
    withProposals: withProposals.map((v) => v.outcome),
    engine: [...items.values()].map((item) => ({ status: item.status, duplicates: (item.duplicates || []).map((d) => d.label || d.id || String(d)).slice(0, 2) })),
    records: group.map((p) => [p.record.subtipo || p.record.tipo, p.record.fecha, p.record.hora || '', p.record.paso || ''].join(' ')),
    supabase: calls.supabase - before,
    reviewError: reviewed.error || null,
  }
}

// Almacén con el estado real de producción.
const store = memoryWatchStore()
store.state.audit.push(seed.audit)
store.state.documents.push(seed.document)

async function run(label, options) {
  const before = calls.supabase
  const docsBefore = store.state.documents.length
  const summary = await runSourceWatch({ ...base, store, fetcher: createFetcher(), supabaseRequests: () => calls.supabase - before, limits: WATCH_LIMITS, ...options })
  report.runs.push({ label, summary: { ...summary, checkpoint: Object.keys(summary.checkpoint || {}).length }, newDocuments: store.state.documents.length - docsBefore })
  console.log(label, JSON.stringify(summary.proposals), summary.cursor, '→', summary.nextCursor, `${summary.durationMs} ms`)
}

await run('R1 · Simular (cursor 16)', { dryRun: true })
await run('R2 · Ejecutar (cursor 16)', { dryRun: false })
await run('R3 · Ejecutar (cursor 32)', { dryRun: false })
await run('R4 · Ejecutar (cursor 0, vuelta cerrada)', { dryRun: false })
await run('R5 · Repetición forzada de las 48', { dryRun: true, force: true, limits: { ...WATCH_LIMITS, sourcesPerRun: 500, timeBudgetMs: 240_000, maxDocumentsPerRun: 100 } })

report.proposals = store.state.documents.filter((row) => row.analysis?.input_text).map((row) => ({
  title: row.source_title, source: row.source_url, outcomes: row.analysis.vigia.outcomes,
  excludedByDefault: Object.keys(row.application_summary?.review?.include || {}),
  records: parseStructuredIngest(row.analysis.input_text).records.map((record) => ({ kind: record.kind, subtype: record.subtype || '', date: record.date || record.startDate || '', time: record.time || '', confidence: record.confidence || '', notes: String(record.notes || '').slice(0, 260), evidence: String(record.evidence || '').slice(0, 260) })),
}))

await mkdir('qa-automation-06', { recursive: true })
await writeFile('qa-automation-06/results.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify(report.despojado, null, 2))
