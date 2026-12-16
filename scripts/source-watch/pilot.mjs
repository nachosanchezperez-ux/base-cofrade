#!/usr/bin/env node
// HC-AUTOMATION-01 · Piloto del vigía de fuentes. SOLO LECTURA. Sin IA.
//
// 1. Toma las webs oficiales que ya están en Hilo (entity_social_links,
//    platform = website) de Hermandades y Bandas publicadas.
// 2. Lee sus canales públicos (API de WordPress, RSS/Atom), respetando robots.txt,
//    con una petición cada vez por web, tiempo máximo y agente identificado.
// 3. Detecta lo nuevo o cambiado frente al estado anterior (--state).
// 4. Extrae convocatorias con reglas (lib/source-watch/extract.js).
// 5. Las pasa por el MISMO motor que Panel → Ingesta estructurada: resolución de
//    entidades, duplicados contra lo publicado y certificador. No guarda nada.
// 6. Idempotencia: repite el circuito sobre la misma información (pasada 2 con
//    el estado de la 1, pasada 3 forzando todo) y compara identificadores y lotes.
//
// Uso: node --import ./scripts/structured-ingest/register.mjs scripts/source-watch/pilot.mjs --out=watch-report
// Variables: NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (lectura pública).

import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = Object.fromEntries(process.argv.slice(2).map((arg) => { const [key, ...rest] = arg.replace(/^--/, '').split('='); return [key, rest.join('=') || 'true'] }))
const outDir = path.resolve(ROOT, args.out || 'watch-report')
const MAX_SOURCES = Number(args['max-sources'] || 60)
const LOOKBACK_DAYS = Number(args['lookback-days'] || 60)
const TIMEOUT_MS = 10_000
const CONCURRENCY = 3
const AGENT = 'HiloCofradeBot/0.1 (+https://hilocofrade.es; vigia de fuentes, solo lectura)'
const today = args.today || new Date().toISOString().slice(0, 10)

const contacted = new Map()
let bytes = 0
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  contacted.set(url.host, (contacted.get(url.host) || 0) + 1)
  return originalFetch(input, init)
}

const { createClient } = await import('@supabase/supabase-js')
const { parseStructuredIngest } = await import('@/lib/ingest/structured/contract')
const { resolveStructuredReferences, computeStructuredReview } = await import('@/lib/panel/structured-ingestion')
const { extractProposals, toIngestDocument, contentHash } = await import('@/lib/source-watch/extract')
const { parseFeed, parseWordPressPosts, discoverFeedLinks, robotsAllows } = await import('@/lib/source-watch/feeds')

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) { console.error('Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'); process.exit(2) }
const supabaseHost = new URL(url).host
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// ── 1. Registro de fuentes (datos existentes, sin tabla nueva) ────────────────
const { data: links, error } = await client
  .from('entity_social_links')
  .select('url, entity_id, entities!inner(name, entity_type, status)')
  .eq('platform', 'website')
  .eq('is_public', true)
  .in('entities.entity_type', ['brotherhood', 'band'])
  .eq('entities.status', 'published')
  .limit(500)
if (error) { console.error('No se pudo leer el registro de fuentes:', error.message); process.exit(2) }

const byOrigin = new Map()
for (const link of links || []) {
  try {
    const origin = new URL(link.url).origin
    const current = byOrigin.get(origin)
    // Si una web la comparten Hermandad y banda (p. ej. su sección musical), manda la Hermandad.
    if (!current || (current.owner.type !== 'brotherhood' && link.entities.entity_type === 'brotherhood')) {
      byOrigin.set(origin, { origin, url: link.url, owner: { id: link.entity_id, type: link.entities.entity_type, name: link.entities.name }, shared: current ? [current.owner.name] : [] })
    } else if (current.owner.name !== link.entities.name) current.shared.push(link.entities.name)
  } catch {}
}
const sources = [...byOrigin.values()].sort((a, b) => a.origin.localeCompare(b.origin)).slice(0, MAX_SOURCES)

async function get(target, accept = '*/*') {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const started = Date.now()
  try {
    const response = await fetch(target, { headers: { 'user-agent': AGENT, accept }, redirect: 'follow', signal: controller.signal })
    const body = response.ok ? await response.text() : ''
    bytes += body.length
    return { ok: response.ok, status: response.status, body, type: response.headers.get('content-type') || '', ms: Date.now() - started, finalUrl: response.url }
  } catch (cause) {
    return { ok: false, status: cause?.name === 'AbortError' ? 'timeout' : 'network', body: '', ms: Date.now() - started }
  } finally {
    clearTimeout(timer)
  }
}

// ── 2. Lectura de canales ─────────────────────────────────────────────────────
async function readSource(source) {
  const result = { ...source, status: '', channel: '', items: [], requests: 0, ms: 0 }
  const started = Date.now()
  const robots = await get(`${source.origin}/robots.txt`, 'text/plain'); result.requests++
  const allowed = (pathName) => !robots.ok || robotsAllows(robots.body, pathName)
  if (robots.status === 'timeout' || robots.status === 'network') { result.status = `inaccesible (${robots.status})`; result.ms = Date.now() - started; return result }

  if (allowed('/wp-json/')) {
    const wp = await get(`${source.origin}/wp-json/wp/v2/posts?per_page=15&_fields=id,date,date_gmt,modified_gmt,link,title,content`, 'application/json'); result.requests++
    if (wp.ok && /json/.test(wp.type)) {
      try { result.items = parseWordPressPosts(JSON.parse(wp.body)); result.channel = 'wordpress' } catch {}
    }
  }
  if (!result.items.length && allowed('/feed/')) {
    const feed = await get(`${source.origin}/feed/`, 'application/rss+xml, application/xml'); result.requests++
    if (feed.ok && /<(rss|feed)[\s>]/i.test(feed.body)) { result.items = parseFeed(feed.body); result.channel = 'rss' }
  }
  if (!result.items.length && allowed('/')) {
    const home = await get(source.url, 'text/html'); result.requests++
    if (!home.ok) result.status = `inaccesible (HTTP ${home.status})`
    else {
      const [feedUrl] = discoverFeedLinks(home.body, home.finalUrl || source.origin)
      if (feedUrl && allowed(new URL(feedUrl).pathname)) {
        const feed = await get(feedUrl, 'application/rss+xml, application/xml'); result.requests++
        if (feed.ok) { result.items = parseFeed(feed.body); result.channel = 'rss' }
      }
    }
  }
  if (!allowed('/') && !result.items.length) result.status = 'excluida por robots.txt'
  if (!result.status) result.status = result.items.length ? 'ok' : 'sin canal público legible'
  const since = new Date(Date.parse(today) - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10)
  result.items = result.items.filter((item) => !item.published || item.published >= since)
  result.ms = Date.now() - started
  return result
}

const read = []
for (let index = 0; index < sources.length; index += CONCURRENCY) {
  read.push(...await Promise.all(sources.slice(index, index + CONCURRENCY).map(readSource)))
}

// ── 3-5. Circuito editorial (repetible sobre la misma información) ───────────
// Los lotes llevan identificadores nuevos (uuid) en cada simulación: se
// renumeran por orden de aparición para comparar solo el contenido.
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const fingerprint = (value) => {
  const seen = new Map()
  const text = JSON.stringify(value).replace(UUID, (id) => { if (!seen.has(id)) seen.set(id, `id${seen.size}`); return seen.get(id) })
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

async function pass(state, { force = false } = {}) {
  const nextState = { ...state }
  const counts = { items: 0, new: 0, modified: 0, unchanged: 0 }
  const proposals = []
  for (const source of read) {
    for (const item of source.items) {
      counts.items++
      const hash = contentHash(item)
      const previous = state[item.guid]
      const change = !previous ? 'new' : previous !== hash ? 'modified' : 'unchanged'
      counts[change]++
      nextState[item.guid] = hash
      if (change === 'unchanged' && !force) continue
      for (const proposal of extractProposals(item, source.owner, { today })) proposals.push({ ...proposal, detected: change, origin: source.origin })
    }
  }
  const reviewed = []
  const bySource = new Map()
  for (const proposal of proposals.filter((entry) => entry.record)) {
    if (!bySource.has(proposal.origin)) bySource.set(proposal.origin, [])
    bySource.get(proposal.origin).push(proposal)
  }
  for (const [origin, group] of bySource) {
    const parsed = parseStructuredIngest(JSON.stringify(toIngestDocument(group)))
    if (parsed.errors.length) { reviewed.push({ origin, error: parsed.errors.join(' · '), group }); continue }
    try {
      const resolutions = await resolveStructuredReferences(client, parsed.records)
      const review = await computeStructuredReview(client, { document: parsed.document, records: parsed.records, resolutions }, {})
      reviewed.push({
        origin,
        group,
        batch: fingerprint(review.built.records.map((record) => ({ table: record.table, data: record.data }))),
        rows: review.built.records.length,
        items: review.preview.items.map((item) => ({
          proposal: group[item.index]?.id,
          status: item.status,
          included: item.included,
          blocking: item.blocking,
          duplicates: item.duplicates.map((duplicate) => `${duplicate.level}: ${duplicate.label}`),
          warnings: item.warnings.map((warning) => warning.message),
        })),
        certifier: review.certification.summary,
      })
    } catch (cause) {
      reviewed.push({ origin, group, error: cause instanceof Error ? cause.message : String(cause) })
    }
  }
  return { counts, proposals, reviewed, nextState }
}

const prior = args.state ? JSON.parse(await readFile(path.resolve(ROOT, args.state), 'utf8').catch(() => '{}')) : {}
const pass1 = await pass(prior)
const pass2 = await pass(pass1.nextState)
const pass3 = await pass(pass1.nextState, { force: true })

const ids = (run) => run.proposals.map((proposal) => proposal.id).sort()
const batches = (run) => run.reviewed.map((entry) => `${entry.origin}:${entry.batch || entry.error}`).sort()
const idempotency = {
  secondRunNewOrModified: pass2.counts.new + pass2.counts.modified,
  secondRunProposals: pass2.proposals.length,
  sameIdsWhenForced: JSON.stringify(ids(pass1)) === JSON.stringify(ids(pass3)),
  sameBatchesWhenForced: JSON.stringify(batches(pass1)) === JSON.stringify(batches(pass3)),
}

// ── Informe ──────────────────────────────────────────────────────────────────
const statusCount = (status) => pass1.proposals.filter((proposal) => proposal.status === status).length
const reviewItems = pass1.reviewed.flatMap((entry) => entry.items || [])
const engineCount = (status) => reviewItems.filter((item) => item.status === status).length
const foreign = [...contacted.entries()].filter(([host]) => host !== supabaseHost)
const supabaseRequests = contacted.get(supabaseHost) || 0

const lines = [
  '# HC-AUTOMATION-01 · Piloto del vigía de fuentes',
  '',
  `Generado: ${new Date().toISOString()} · hoy = ${today} · solo lectura · sin IA ni OCR · nada guardado ni publicado.`,
  '',
  '## Resumen',
  '',
  `- Fuentes (webs oficiales en Hilo): ${sources.length} · con canal legible: ${read.filter((source) => source.status === 'ok').length} · inaccesibles o sin canal: ${read.filter((source) => source.status !== 'ok').length}`,
  `- Publicaciones de los últimos ${LOOKBACK_DAYS} días: ${pass1.counts.items} (nuevas ${pass1.counts.new}, cambiadas ${pass1.counts.modified}, sin cambios ${pass1.counts.unchanged})`,
  `- Clasificación: propuestas ${statusCount('candidate')} · a revisión (confianza baja, rectificación o cancelación) ${statusCount('review')} · ya pasadas ${statusCount('past')} · sin fecha u otro dato ${statusCount('incomplete')} · noticias sin acto ${statusCount('skipped')}`,
  `- Motor de Ingesta estructurada: listas ${engineCount('ready')} · revisar ${engineCount('possible')} · ya existen en Hilo ${engineCount('duplicate')} · bloqueadas ${engineCount('blocked')}`,
  `- Consumo: ${[...contacted.values()].reduce((sum, count) => sum + count, 0)} peticiones (${foreign.reduce((sum, [, count]) => sum + count, 0)} a ${foreign.length} webs, ${supabaseRequests} a Supabase, todas de lectura) · ${(bytes / 1024 / 1024).toFixed(1)} MB descargados`,
  '',
  '## Idempotencia',
  '',
  `- Segunda ejecución con el estado de la primera: ${idempotency.secondRunNewOrModified} publicaciones nuevas o cambiadas y ${idempotency.secondRunProposals} propuestas (esperado: 0 y 0).`,
  `- Tercera ejecución forzando todo: identificadores de propuesta ${idempotency.sameIdsWhenForced ? 'idénticos' : 'DISTINTOS'} y lotes ${idempotency.sameBatchesWhenForced ? 'idénticos' : 'DISTINTOS'} a la primera.`,
  '',
  '## Fuentes',
  '',
  '| Web | Entidad | Estado | Canal | Publicaciones | Peticiones | ms |',
  '|---|---|---|---|---|---|---|',
  ...read.map((source) => `| ${source.origin} | ${source.owner.name}${source.shared?.length ? ` (también: ${source.shared.join(', ')})` : ''} | ${source.status} | ${source.channel || '—'} | ${source.items.length} | ${source.requests} | ${source.ms} |`),
  '',
  '## Propuestas',
  '',
]
for (const entry of pass1.reviewed) {
  lines.push(`### ${entry.origin}`)
  if (entry.error) lines.push(`- Error: ${entry.error}`)
  for (const [position, proposal] of entry.group.entries()) {
    const item = entry.items?.[position]
    const record = proposal.record
    lines.push(`- **${proposal.title}** · \`${proposal.id}\` · ${record.tipo} ${record.fecha || record.fecha_inicio}${record.fecha_fin ? `→${record.fecha_fin}` : ''}${record.hora ? ` ${record.hora}` : ''}${record.paso ? ` · ${record.paso}` : ''}${record.subtipo ? ` · ${record.subtipo}` : ''} · vigía: ${proposal.status}, confianza ${proposal.confidence}${item ? ` · motor: ${item.status}` : ''}`)
    lines.push(`  - Fuente: ${proposal.sourceUrl}`)
    lines.push(`  - Evidencia: «${record.evidencia.slice(0, 160)}»`)
    for (const reason of proposal.reasons) lines.push(`  - ⚠ ${reason}`)
    for (const message of item?.blocking || []) lines.push(`  - ⛔ ${message}`)
    for (const message of item?.duplicates || []) lines.push(`  - ⧉ ${message}`)
  }
}
const others = pass1.proposals.filter((proposal) => !proposal.record && proposal.status !== 'skipped')
if (others.length) {
  lines.push('', '## Descartadas con motivo', '')
  for (const proposal of others) lines.push(`- ${proposal.title} (${proposal.kind}) · ${proposal.reasons.join(' · ')} · ${proposal.sourceUrl}`)
}

await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, 'watch.md'), `${lines.join('\n')}\n`)
await writeFile(path.join(outDir, 'watch.json'), JSON.stringify({ today, sources: read.map(({ items, ...source }) => ({ ...source, items: items.length })), pass1: { counts: pass1.counts, proposals: pass1.proposals, reviewed: pass1.reviewed }, idempotency, contacted: Object.fromEntries(contacted), bytes }, null, 2))
await writeFile(path.join(outDir, 'state.json'), JSON.stringify(pass1.nextState, null, 2))
console.log(lines.join('\n'))
if (!idempotency.sameIdsWhenForced || !idempotency.sameBatchesWhenForced || idempotency.secondRunProposals) process.exit(1)
