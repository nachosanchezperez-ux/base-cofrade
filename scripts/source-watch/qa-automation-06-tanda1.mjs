#!/usr/bin/env node
// Temporal · lectura de prueba de las 22 webs de la tanda 1 (solo lectura).
import { mkdir, writeFile } from 'node:fs/promises'
const today = new Date().toISOString().slice(0, 10)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const host = new URL(url).host
const calls = { supabase: 0 }
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const target = new URL(typeof input === 'string' ? input : input.url)
  if (target.host === host) {
    calls.supabase++
    const method = (init?.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') throw new Error(`Escritura bloqueada: ${method}`)
  }
  return originalFetch(input, init)
}
const { createClient } = await import('@supabase/supabase-js')
const { resolveStructuredReferences, computeStructuredReview } = await import('@/lib/panel/structured-ingestion')
const { createFetcher, loadWatchSources, readSource, reviewGroup } = await import('@/lib/source-watch/run')
const { classifyOutcome, buildReviewDocument } = await import('@/lib/source-watch/circuit')
const { extractProposals, toIngestDocument } = await import('@/lib/source-watch/extract')
const NEW = ['hermandaddelamilagrosa.es','www.hermandaddelaresurreccion.com','hermandaddelosdolores.org','hermandaddelosestudiantes.es','hermandad-estrella.org','www.hermandadmisericordia.com','hermandadsanroque.com','lanzada.org','trescaidas.org','www.amargura.org','esperanzadetriana.es','www.gran-poder.es','hermandadbuenfin.es','www.hermandaddeelsilencio.org','www.hermandaddelapaz.org','hermandaddelased.org','hermandaddelcachorro.org','hermandaddemontesion.com','www.hermandaddepasion.org','www.hermandaddesanbernardo.com','laquintaangustia.org','veracruzsevilla.org']
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const engine = { resolveStructuredReferences, computeStructuredReview }
const all = await loadWatchSources(client)
const sources = all.filter((s) => NEW.includes(new URL(s.origin).host))
const fetcher = createFetcher()
const report = { today, total: all.length, tanda: sources.length, rows: [] }
const started = Date.now()
for (const source of sources) {
  const t0 = Date.now()
  const read = await readSource(source, { get: fetcher.get, today })
  const group = (read.items || []).flatMap((item) => extractProposals(item, source.owner, { today })).filter((p) => p.record)
  let outcomes = [], documents = 0, doubtful = 0, records = []
  if (group.length) {
    const reviewed = await reviewGroup(client, source.origin, group, engine)
    const items = new Map((reviewed.review?.preview?.items || []).map((item) => [item.index, item]))
    const verdicts = group.map((p, i) => classifyOutcome(p, items.get(i), new Set()))
    outcomes = verdicts.map((v) => v.outcome)
    const built = buildReviewDocument(toIngestDocument(group), group, verdicts)
    if (built.onlyDoubtful) doubtful = built.document.registros.length
    else if (built.document.registros.length) documents = 1
    records = group.map((p, i) => ({ kind: p.record.tipo, sub: p.record.subtipo || p.record.culto || p.record.salida || '', date: p.record.fecha || p.record.fecha_inicio, time: p.record.hora || '', conf: p.confidence, outcome: verdicts[i].outcome, reason: verdicts[i].reason, title: String(p.title || '').slice(0, 90) }))
  }
  report.rows.push({ origin: source.origin, owner: source.owner.name, status: read.status, channel: read.channel, items: (read.items || []).length, proposals: group.length, outcomes, documents, doubtful, ms: Date.now() - t0, records })
  console.log(source.owner.name, read.status, read.channel, (read.items || []).length, group.length, outcomes.join(','))
}
report.ms = Date.now() - started
report.requests = fetcher.stats
report.supabase = calls.supabase
await mkdir('qa-automation-06', { recursive: true })
await writeFile('qa-automation-06/tanda1.json', JSON.stringify(report, null, 2))
