#!/usr/bin/env node
// HC-AUTOMATION-04 · Certificación del vigía con datos reales, en solo lectura.
// Rama temporal de auditoría: no se fusiona.
//   A · «Simular» como el Panel: misma función y límites (16 webs desde el cursor 0, 45 s).
//   B · Vuelta completa a las 48 webs, escrituras a memoria (lo que dejaría «Ejecutar»).
//   C · Repetición con el punto de control de B y repetición forzada (duplicados).
//   D · Prueba de canal de las webs candidatas de `sources` (sin alta).
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const out = path.resolve(ROOT, process.argv[2] || 'qa-automation-04')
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
const { createFetcher, readSources } = await import('@/lib/source-watch/run')
const { WATCH_LIMITS } = await import('@/lib/source-watch/circuit')
const { extractProposals } = await import('@/lib/source-watch/extract')

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const engine = { resolveStructuredReferences, computeStructuredReview }
const base = { client, engine, contract: INGEST_CONTRACT_ID, modelName: STRUCTURED_MODEL_NAME, today }

async function timed(label, store, options) {
  const before = calls.supabase
  const summary = await runSourceWatch({ ...base, store, fetcher: createFetcher(), supabaseRequests: () => calls.supabase - before, ...options })
  return { label, summary: { ...summary, checkpoint: Object.keys(summary.checkpoint).length } }
}

// A · Simular (Panel): almacén vacío porque en producción no hay ninguna ejecución previa del vigía.
const panelStore = memoryWatchStore()
const A = await timed('A · Simular como el Panel (16 webs)', panelStore, { dryRun: true, limits: WATCH_LIMITS })

// B y C · vuelta completa, repetición y repetición forzada.
const store = memoryWatchStore()
const full = { ...WATCH_LIMITS, sourcesPerRun: 500, timeBudgetMs: 240_000, maxDocumentsPerRun: 100 }
const B = await timed('B · Vuelta completa (48 webs)', store, { dryRun: false, limits: full })
const C1 = await timed('C1 · Repetición con punto de control', store, { dryRun: false, limits: full })
const C2 = await timed('C2 · Repetición forzada', store, { dryRun: false, limits: full, force: true })

const proposals = store.state.documents.map((row) => {
  const parsed = parseStructuredIngest(row.analysis.input_text)
  return {
    title: row.source_title,
    source: row.source_url,
    outcomes: row.analysis.vigia.outcomes,
    excludedByDefault: Object.keys(row.application_summary?.review?.include || {}),
    records: parsed.records.map((record) => ({
      kind: record.kind,
      date: record.date || record.startDate || '',
      time: record.time || '',
      brotherhood: record.brotherhood || '',
      subtype: record.subtype || record.cultType || '',
      confidence: record.raw.confianza || '',
      change: record.raw.cambio || '',
      notes: (record.raw.notas || '').slice(0, 240),
      evidence: (record.evidence || '').slice(0, 240),
      sourceUrl: record.sourceUrl || '',
    })),
    parseErrors: parsed.errors.length,
  }
})

// D · candidatas.
const tsv = await readFile(path.join(ROOT, 'scripts/source-watch/candidates-2026-12-17.tsv'), 'utf8')
const FOREIGN = /(cadenaser|europapress|periodicodigital|artesacro|dipusevilla|juntadeandalucia|aytomoguer|pilas\.es|tocina\.es|sanlucarlamayor|elcastillodelasguardas|turismodeosuna|federband|cofradiasyhermandades|hermandadesdegranada|siete-palabras|hermandadesdeparadas|parroquia|capuchinossevilla|jesusobrero|colegiatadeosuna)/i
const candidates = tsv.trim().split('\n').map((line) => {
  const [site, name, type] = line.split('\t')
  const origin = new URL(site).origin
  const host = new URL(site).host
  let verdict = 'propia'
  if (FOREIGN.test(host)) verdict = 'ajena (prensa, institución, parroquia o directorio)'
  else if (type === 'band' && /(hermandad|cofradia|santoentierro|noticias|descendimiento|lapazmalaga|humilladero|humildad)/i.test(host)) verdict = 'de la Hermandad, no de la banda'
  return { origin, url: site, host, owner: { id: null, type, name }, verdict }
})
const probe = createFetcher()
const startedD = Date.now()
const read = process.env.SKIP_CANDIDATES ? [] : await readSources(candidates, { get: probe.get, today })
const D = read.map((source) => {
  const props = source.items.flatMap((item) => extractProposals(item, source.owner, { today }))
  return { host: source.host, name: source.owner.name, type: source.owner.type, verdict: source.verdict, status: source.status, channel: source.channel, items: source.items.length, futureActs: props.filter((p) => p.record).length }
})

const report = { today, runs: [A, B, C1, C2], proposals, candidates: { total: D.length, ms: Date.now() - startedD, requests: probe.stats.requests, bytes: probe.stats.bytes, rows: D } }
await mkdir(out, { recursive: true })
await writeFile(path.join(out, 'results.json'), JSON.stringify(report, null, 1))
for (const { label, summary: s } of report.runs) {
  console.log(`${label}: webs ${s.sources.reviewed}/${s.sources.total} · ok ${s.sources.ok} · inaccesibles ${s.sources.unreachable.length} · publicaciones ${s.items.items} · cambios ${s.items.sourcesChanged} · sin cambios ${s.items.sourcesUnchanged} · ${JSON.stringify(s.proposals)} · docs ${s.documents.length} · ya preparadas ${s.skippedDocuments} · web ${s.requests.web} · supabase ${s.requests.supabase} · ${Math.round(s.durationMs / 1000)} s`)
}
const tally = D.reduce((acc, row) => { const k = `${row.verdict} · ${row.status}`; acc[k] = (acc[k] || 0) + 1; return acc }, {})
console.log(JSON.stringify(tally, null, 1))
