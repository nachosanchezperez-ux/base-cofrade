#!/usr/bin/env node
// HC-AUTOMATION-02 · Simulación del vigía programado con datos reales.
//
// Ejecuta la MISMA función que la ruta /api/cron/source-watch (lib/source-watch/cycle.js)
// contra las webs reales y la base real en SOLO LECTURA (clave publicable). Lo
// que la ruta escribiría (propuestas en document_imports y la línea de
// audit_log) va a un almacén en memoria, para comprobar:
//   1. ejecución 1: qué propuestas dejaría a revisión y con qué clase;
//   2. ejecución 2 con su punto de control: 0 propuestas nuevas;
//   3. ejecución 3 forzando la relectura: 0 propuestas (las reconoce por su huella).
// Cada vuelta recorre el censo en lotes con los límites de producción, y mide cuánto tarda.
//
// Uso: node --import ./scripts/structured-ingest/register.mjs scripts/source-watch/cycle.mjs --out=watch-cycle

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((arg) => { const [key, ...rest] = arg.replace(/^--/, '').split('='); return [key, rest.join('=') || 'true'] }))
const outDir = path.resolve(ROOT, args.out || 'watch-cycle')
const today = args.today || new Date().toISOString().slice(0, 10)

const supabaseCalls = { count: 0 }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) { console.error('Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'); process.exit(2) }
const supabaseHost = new URL(url).host
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const target = new URL(typeof input === 'string' ? input : input.url)
  if (target.host === supabaseHost) {
    supabaseCalls.count++
    if ((init?.method || 'GET').toUpperCase() !== 'GET' && (init?.method || 'GET').toUpperCase() !== 'HEAD') throw new Error(`Escritura bloqueada en la simulación: ${init.method} ${target.pathname}`)
  }
  return originalFetch(input, init)
}

const { createClient } = await import('@supabase/supabase-js')
const { resolveStructuredReferences, computeStructuredReview } = await import('@/lib/panel/structured-ingestion')
const { INGEST_CONTRACT_ID, STRUCTURED_MODEL_NAME, parseStructuredIngest } = await import('@/lib/ingest/structured/contract')
const { runSourceWatch, memoryWatchStore } = await import('@/lib/source-watch/cycle')
const { createFetcher, loadUpcomingOwners } = await import('@/lib/source-watch/run')
const { WATCH_LIMITS } = await import('@/lib/source-watch/circuit')

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const store = memoryWatchStore()
// Los pendientes (Ingesta, lotes, Colabora) solo los lee el equipo del Panel: aquí no.
const engine = { resolveStructuredReferences, computeStructuredReview, loadUpcomingOwners, loadPendingActs: async () => [] }
// Mismos límites que en producción: cada vuelta al censo son varios lotes.
const limits = { ...WATCH_LIMITS, sourcesPerRun: Number(args['sources-per-run'] || WATCH_LIMITS.sourcesPerRun) }
const sum = (list, pick) => list.reduce((total, entry) => total + (pick(entry) || 0), 0)

// Una vuelta completa: lotes hasta que todas las webs se han intentado.
let clock = Date.now()
async function run(label, options = {}) {
  const started = new Date(clock).toISOString()
  const batches = []
  for (let index = 0; index < 30; index++) {
    const before = supabaseCalls.count
    const cpu = process.cpuUsage()
    clock += 60_000
    const summary = await runSourceWatch({ client, store, engine, contract: INGEST_CONTRACT_ID, modelName: STRUCTURED_MODEL_NAME, today, now: new Date(clock), dryRun: false, limits, fetcher: createFetcher(), supabaseRequests: () => supabaseCalls.count - before, ...options })
    const used = process.cpuUsage(cpu)
    batches.push({ ...summary, cpuMs: Math.round((used.user + used.system) / 1000) })
    const { checkpoint } = await store.loadCheckpoint()
    const pending = summary.sources.total - Object.values(checkpoint).filter((entry) => entry.t > started).length
    if (pending <= 0) break
  }
  const last = Object.values((await store.loadCheckpoint()).checkpoint)
  const summary = {
    sources: { total: batches[0].sources.total, reviewed: last.filter((entry) => entry.t > started).length, ok: last.filter((entry) => !entry.f && !entry.s).length, withoutChannel: last.filter((entry) => !entry.f && entry.s).length, unreachable: last.filter((entry) => entry.f), robots: sum(batches, (entry) => entry.sources.robots) },
    items: Object.fromEntries(['items', 'sourcesChanged', 'sourcesUnchanged', 'withoutAct', 'doubtful'].map((key) => [key, sum(batches, (entry) => entry.items[key])])),
    proposals: Object.fromEntries(['nueva', 'rectificacion', 'cancelacion', 'duplicado'].map((key) => [key, sum(batches, (entry) => entry.proposals[key])])),
    documents: batches.flatMap((entry) => entry.documents),
    notices: batches.flatMap((entry) => entry.notices),
    skippedDocuments: sum(batches, (entry) => entry.skippedDocuments),
    errors: batches.flatMap((entry) => entry.errors),
    requests: { web: sum(batches, (entry) => entry.requests.web), supabase: sum(batches, (entry) => entry.requests.supabase), bytes: sum(batches, (entry) => entry.requests.bytes) },
    durationMs: sum(batches, (entry) => entry.durationMs),
    checkpoint: batches.at(-1).checkpoint,
    batches: batches.map((entry) => ({ webs: entry.sources.reviewed, deferred: entry.sources.deferred, ms: entry.durationMs, cpuMs: entry.cpuMs, web: entry.requests.web, supabase: entry.requests.supabase, bytes: entry.requests.bytes })),
  }
  return { label, summary }
}

const runs = [await run('1 · primera vuelta'), await run('2 · con el punto de control'), await run('3 · forzando la relectura', { force: true })]

// Cada propuesta guardada debe volver a leerse en la Ingesta estructurada igual.
const rowChecks = store.state.documents.map((row) => {
  const parsed = parseStructuredIngest(row.analysis.input_text)
  return {
    id: row.id,
    source: row.source_url,
    title: row.source_title,
    status: row.status,
    origin: parsed.document?.origin,
    records: parsed.records.length,
    parseErrors: parsed.errors.length + parsed.records.reduce((sum, record) => sum + record.errors.length, 0),
    excludedByDefault: Object.keys(row.application_summary?.review?.include || {}).length,
    outcomes: row.analysis.vigia.outcomes,
    changes: row.analysis.vigia.changes,
    detail: parsed.records.map((record) => `${record.kind} ${record.date || record.startDate || ''}${record.time ? ` ${record.time}` : ''} · ${record.brotherhood || record.title || ''}${record.place ? ` · en ${record.place}` : ''}${record.route ? ` · recorrido: ${record.route.slice(0, 80)}` : ''} · confianza ${record.raw.confianza || '—'}${record.raw.cambio ? ` · ${record.raw.cambio}` : ''}`),
  }
})

const idem = {
  secondRunDocuments: runs[1].summary.documents.length,
  thirdRunDocuments: runs[2].summary.documents.length,
  thirdRunSkipped: runs[2].summary.skippedDocuments,
  auditRows: store.state.audit.filter((row) => row.object_type === 'automation_run').length,
}
const complete = runs.every(({ summary }) => summary.sources.reviewed === summary.sources.total)
const ok = complete && idem.secondRunDocuments === 0 && idem.thirdRunDocuments === 0 && runs[2].summary.notices.length === 0 && rowChecks.every((row) => row.parseErrors === 0 && row.origin === 'vigia' && row.status === 'review')

const lines = ['# HC-AUTOMATION-02 · Simulación del vigía programado', '', `Generado: ${new Date().toISOString()} · hoy = ${today} · webs y base reales en solo lectura · escrituras a memoria.`, '']
for (const { label, summary } of runs) {
  const { sources, items, proposals, documents, skippedDocuments, errors, requests, durationMs } = summary
  lines.push(`## Vuelta ${label}`, '',
    `- Lotes: ${summary.batches.length} · ${summary.batches.map((entry) => `${entry.webs} webs en ${Math.round(entry.ms / 1000)} s (${entry.cpuMs} ms de CPU, ${entry.web} + ${entry.supabase} peticiones, ${(entry.bytes / 1048576).toFixed(1)} MB${entry.deferred ? `, ${entry.deferred} aplazadas` : ''})`).join(' · ')}`,
    `- Webs: ${sources.reviewed} de ${sources.total} · con canal ${sources.ok} · sin canal ${sources.withoutChannel} · inaccesibles ${sources.unreachable.length} · robots ${sources.robots}`,
    `- Publicaciones: ${items.items} · webs con cambios ${items.sourcesChanged} · sin cambios (punto de control) ${items.sourcesUnchanged} · sin acto ${items.withoutAct}`,
    `- Clases: nuevas ${proposals.nueva} · rectificaciones ${proposals.rectificacion} · cancelaciones ${proposals.cancelacion} · duplicadas ${proposals.duplicado}`,
    `- Propuestas a revisión (document_imports): ${documents.length} · ya preparadas antes ${skippedDocuments}`,
    `- Peticiones: ${requests.web} a webs · ${requests.supabase} a Supabase · ${(requests.bytes / 1024 / 1024).toFixed(1)} MB · ${Math.round(durationMs / 1000)} s`,
    `- Avisos para leer: ${summary.notices.length}`,
    ...(errors.length ? ['- Avisos:', ...errors.map((error) => `  - ${error}`)] : []),
    '')
}
lines.push('## Propuestas que quedarían en Panel → Ingesta estructurada', '')
for (const row of rowChecks) {
  lines.push(`- ${row.title} · ${row.records} registros · clases ${row.outcomes.join(', ')}${row.excludedByDefault ? ` · ${row.excludedByDefault} desmarcados por ser cambios` : ''} · relectura ${row.parseErrors ? 'CON ERRORES' : 'correcta'}`)
  for (const detail of row.detail) lines.push(`  - ${detail}`)
  for (const change of Object.values(row.changes || {})) lines.push(`  - ${change.reason}${change.diff.map((entry) => ` · ${entry.field}: ${entry.before || '—'} → ${entry.after}`).join('')}`)
  lines.push(`  - Fuente: ${row.source}`)
}
lines.push('', '## Avisos para leer', '', ...runs[0].summary.notices.map((notice) => `- [${notice.k}] ${notice.d} · ${notice.o} · ${notice.t}`), '', '## Webs con error', '', ...Object.entries(runs[2].summary.checkpoint).filter(([, entry]) => entry.f).map(([origin, entry]) => `- ${origin}: ${entry.s} (${entry.f} seguidos)`))
lines.push('', '## Idempotencia', '', `- Ejecución 2: ${idem.secondRunDocuments} propuestas (esperado 0).`, `- Ejecución 3 forzada: ${idem.thirdRunDocuments} propuestas, ${idem.thirdRunSkipped} reconocidas como ya preparadas (esperado 0 propuestas).`, `- Líneas de audit_log (automation_run): ${idem.auditRows}.`, '', ok ? '**Resultado: correcto.**' : '**Resultado: FALLO.**')

await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, 'cycle.md'), `${lines.join('\n')}\n`)
await writeFile(path.join(outDir, 'cycle.json'), JSON.stringify({ today, runs: runs.map(({ label, summary }) => ({ label, summary: { ...summary, checkpoint: Object.keys(summary.checkpoint).length } })), rowChecks, idem, audit: store.state.audit.map((row) => ({ object_type: row.object_type, summary: row.summary })) }, null, 2))
console.log(lines.join('\n'))
if (!ok) process.exit(1)
