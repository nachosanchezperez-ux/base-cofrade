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
const MAX_SOURCES = Number(args['max-sources'] || 200)
const LOOKBACK_DAYS = Number(args['lookback-days'] || 60)
const today = args.today || new Date().toISOString().slice(0, 10)

const contacted = new Map()
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  contacted.set(url.host, (contacted.get(url.host) || 0) + 1)
  return originalFetch(input, init)
}

const { createClient } = await import('@supabase/supabase-js')
const { resolveStructuredReferences, computeStructuredReview } = await import('@/lib/panel/structured-ingestion')
const { noticeOf } = await import('@/lib/source-watch/extract')
const { createFetcher, detectChanges, groupByOrigin, loadWatchSources, readSources, reviewGroup } = await import('@/lib/source-watch/run')

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) { console.error('Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'); process.exit(2) }
const supabaseHost = new URL(url).host
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const engine = { resolveStructuredReferences, computeStructuredReview }

// ── 1-2. Registro de fuentes y lectura de canales (núcleo compartido) ────────
let sources
try { sources = (await loadWatchSources(client)).slice(0, MAX_SOURCES) } catch (cause) { console.error(cause.message); process.exit(2) }
const fetcher = createFetcher()
const read = await readSources(sources, { get: fetcher.get, today, lookbackDays: LOOKBACK_DAYS })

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
  const { counts, proposals, nextState } = detectChanges(read, state, { today, force })
  const reviewed = []
  for (const [origin, group] of groupByOrigin(proposals)) {
    const result = await reviewGroup(client, origin, group, engine)
    if (result.error) { reviewed.push({ origin, error: result.error, group }); continue }
    const { review } = result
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
  `- Consumo: ${[...contacted.values()].reduce((sum, count) => sum + count, 0)} peticiones (${foreign.reduce((sum, [, count]) => sum + count, 0)} a ${foreign.length} webs, ${supabaseRequests} a Supabase, todas de lectura) · ${(fetcher.stats.bytes / 1024 / 1024).toFixed(1)} MB descargados`,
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
    lines.push(`- **${proposal.title}** · \`${proposal.id}\` · ${record.tipo} ${record.fecha || record.fecha_inicio}${record.fecha_fin ? `→${record.fecha_fin}` : ''}${record.hora ? ` ${record.hora}` : ''}${record.paso ? ` · ${record.paso}` : ''}${record.lugar ? ` · en ${record.lugar}` : ''}${record.recorrido ? ' · con recorrido' : ''}${record.subtipo ? ` · ${record.subtipo}` : ''} · vigía: ${proposal.status}, confianza ${proposal.confidence}${item ? ` · motor: ${item.status}` : ''}`)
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

// Avisos para leer en todo el periodo (el vigía solo comunica los de 14 días) y
// títulos que hablan de música o capataces sin llegar a aviso: mide la precisión.
const posts = read.flatMap((source) => source.items.map((item) => ({ item, owner: source.owner, notice: noticeOf(item, source.owner, item.published || today) })))
lines.push('', '## Avisos para leer en el periodo', '', ...posts.filter((post) => post.notice).map(({ item, owner, notice }) => `- [${notice.k}] ${item.published} · ${owner.name} · ${item.title}`))
lines.push('', '## Títulos parecidos sin aviso', '', ...posts.filter((post) => !post.notice && /band|musical|capata|recorrido|itinerari|sede|suspend|cambio/i.test(post.item.title)).map(({ item, owner }) => `- ${item.published} · ${owner.name} · ${item.title}`))

await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, 'watch.md'), `${lines.join('\n')}\n`)
await writeFile(path.join(outDir, 'watch.json'), JSON.stringify({ today, sources: read.map(({ items, ...source }) => ({ ...source, items: items.length })), pass1: { counts: pass1.counts, proposals: pass1.proposals, reviewed: pass1.reviewed }, idempotency, contacted: Object.fromEntries(contacted), bytes: fetcher.stats.bytes }, null, 2))
await writeFile(path.join(outDir, 'state.json'), JSON.stringify(pass1.nextState, null, 2))
console.log(lines.join('\n'))
if (!idempotency.sameIdsWhenForced || !idempotency.sameBatchesWhenForced || idempotency.secondRunProposals) process.exit(1)
