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
// Todas las webs entran en una vuelta (sourcesPerRun alto) para medir la cobertura.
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
const { createFetcher } = await import('@/lib/source-watch/run')
const { WATCH_LIMITS } = await import('@/lib/source-watch/circuit')

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const store = memoryWatchStore()
const engine = { resolveStructuredReferences, computeStructuredReview }
const limits = { ...WATCH_LIMITS, sourcesPerRun: Number(args['sources-per-run'] || 500), timeBudgetMs: 240_000, maxDocumentsPerRun: 100 }

async function run(label, options = {}) {
  const before = supabaseCalls.count
  const summary = await runSourceWatch({ client, store, engine, contract: INGEST_CONTRACT_ID, modelName: STRUCTURED_MODEL_NAME, today, dryRun: false, limits, fetcher: createFetcher(), supabaseRequests: () => supabaseCalls.count - before, ...options })
  return { label, summary }
}

const runs = [await run('1 · primera ejecución'), await run('2 · con el punto de control'), await run('3 · forzando la relectura', { force: true })]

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
    detail: parsed.records.map((record) => `${record.kind} ${record.date || record.startDate || ''}${record.time ? ` ${record.time}` : ''} · ${record.brotherhood || record.title || ''} · confianza ${record.raw.confianza || '—'}${record.raw.cambio ? ` · ${record.raw.cambio}` : ''}`),
  }
})

const idem = {
  secondRunDocuments: runs[1].summary.documents.length,
  thirdRunDocuments: runs[2].summary.documents.length,
  thirdRunSkipped: runs[2].summary.skippedDocuments,
  auditRows: store.state.audit.filter((row) => row.object_type === 'automation_run').length,
}
const ok = idem.secondRunDocuments === 0 && idem.thirdRunDocuments === 0 && rowChecks.every((row) => row.parseErrors === 0 && row.origin === 'vigia' && row.status === 'review')

const lines = ['# HC-AUTOMATION-02 · Simulación del vigía programado', '', `Generado: ${new Date().toISOString()} · hoy = ${today} · webs y base reales en solo lectura · escrituras a memoria.`, '']
for (const { label, summary } of runs) {
  const { sources, items, proposals, documents, skippedDocuments, errors, requests, durationMs } = summary
  lines.push(`## Ejecución ${label}`, '',
    `- Webs: ${sources.reviewed} de ${sources.total} · con canal ${sources.ok} · sin canal ${sources.withoutChannel} · inaccesibles ${sources.unreachable.length} · robots ${sources.robots}`,
    `- Publicaciones: ${items.items} · webs con cambios ${items.sourcesChanged} · sin cambios (punto de control) ${items.sourcesUnchanged} · sin acto ${items.withoutAct}`,
    `- Clases: nuevas ${proposals.nueva} · rectificaciones ${proposals.rectificacion} · cancelaciones ${proposals.cancelacion} · duplicadas ${proposals.duplicado}`,
    `- Propuestas a revisión (document_imports): ${documents.length} · ya preparadas antes ${skippedDocuments}`,
    `- Peticiones: ${requests.web} a webs · ${requests.supabase} a Supabase · ${(requests.bytes / 1024 / 1024).toFixed(1)} MB · ${Math.round(durationMs / 1000)} s`,
    ...(errors.length ? ['- Avisos:', ...errors.map((error) => `  - ${error}`)] : []),
    '')
}
lines.push('## Propuestas que quedarían en Panel → Ingesta estructurada', '')
for (const row of rowChecks) {
  lines.push(`- ${row.title} · ${row.records} registros · clases ${row.outcomes.join(', ')}${row.excludedByDefault ? ` · ${row.excludedByDefault} desmarcados por ser cambios` : ''} · relectura ${row.parseErrors ? 'CON ERRORES' : 'correcta'}`)
  for (const detail of row.detail) lines.push(`  - ${detail}`)
  lines.push(`  - Fuente: ${row.source}`)
}
lines.push('', '## Idempotencia', '', `- Ejecución 2: ${idem.secondRunDocuments} propuestas (esperado 0).`, `- Ejecución 3 forzada: ${idem.thirdRunDocuments} propuestas, ${idem.thirdRunSkipped} reconocidas como ya preparadas (esperado 0 propuestas).`, `- Líneas de audit_log (automation_run): ${idem.auditRows}.`, '', ok ? '**Resultado: correcto.**' : '**Resultado: FALLO.**')

await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, 'cycle.md'), `${lines.join('\n')}\n`)
await writeFile(path.join(outDir, 'cycle.json'), JSON.stringify({ today, runs: runs.map(({ label, summary }) => ({ label, summary: { ...summary, checkpoint: Object.keys(summary.checkpoint).length } })), rowChecks, idem, audit: store.state.audit.map((row) => ({ object_type: row.object_type, summary: row.summary })) }, null, 2))
console.log(lines.join('\n'))
if (!ok) process.exit(1)
