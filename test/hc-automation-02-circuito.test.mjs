import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseStructuredIngest } from '../lib/ingest/structured/contract.js'
import { extractProposals, toIngestDocument } from '../lib/source-watch/extract.js'
import {
  WATCH_LIMITS,
  buildReviewDocument,
  canonicalText,
  classifyOutcome,
  mergeCheckpoint,
  pickBatch,
  sha256,
  watchEnabled,
} from '../lib/source-watch/circuit.js'
import { memoryWatchStore, runSourceWatch } from '../lib/source-watch/cycle.js'
import { AUTOMATION_JOBS, groupRunsByJob, summarizeRun } from '../lib/panel/automations.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const TODAY = '2026-12-16'
const owner = { id: 'e1', type: 'brotherhood', name: 'Hermandad de Prueba' }
const post = (title, text, guid = title) => ({ url: `https://hermandad.example/${encodeURIComponent(guid)}`, guid, title, text, published: '2026-12-12' })

// ── Clasificación ────────────────────────────────────────────────────────────
test('A2 · cuatro clases: nueva, rectificación, cancelación y duplicado', () => {
  const base = { id: 'p1', change: '' }
  assert.equal(classifyOutcome(base, { status: 'ready', duplicates: [] }).outcome, 'nueva')
  assert.equal(classifyOutcome(base, { status: 'blocked', duplicates: [] }).outcome, 'nueva')
  assert.equal(classifyOutcome(base, { status: 'duplicate', duplicates: [{ level: 'duplicate', label: 'Igualá ya registrada' }] }).outcome, 'duplicado')
  assert.equal(classifyOutcome(base, { status: 'ready' }, new Set(['p1'])).outcome, 'duplicado')
  const change = classifyOutcome({ id: 'p2', change: 'rectificacion' }, { status: 'duplicate', duplicates: [{ label: 'Triduo del 18/12' }] })
  assert.deepEqual(change, { outcome: 'rectificacion', reason: 'Acto existente: Triduo del 18/12' })
  assert.equal(classifyOutcome({ id: 'p3', change: 'cancelacion' }, { status: 'ready', duplicates: [] }).outcome, 'cancelacion')
  // Lo ya propuesto manda incluso sobre un cambio: no se repite.
  assert.equal(classifyOutcome({ id: 'p3', change: 'cancelacion' }, { status: 'ready' }, new Set(['p3'])).outcome, 'duplicado')
})

test('A2 · el documento a revisión quita duplicados, lleva confianza y desmarca los cambios', () => {
  const group = [
    ...extractProposals(post('Igualá de costaleros del palio', 'Será el viernes 9 de enero a las 21:00 horas.', 'a'), owner, { today: TODAY }),
    ...extractProposals(post('Solemne Triduo', 'Se aplaza al 20 de diciembre a las 20:00 h por obras.', 'b'), owner, { today: TODAY }),
    ...extractProposals(post('Besamanos', 'Besamanos el 19 de diciembre a las 10:00 h.', 'c'), owner, { today: TODAY }),
  ].map((proposal) => ({ ...proposal, origin: 'https://hermandad.example' }))
  assert.equal(group.length, 3)
  const verdicts = [{ outcome: 'nueva', reason: '' }, { outcome: 'rectificacion', reason: 'Acto existente: Triduo' }, { outcome: 'duplicado', reason: 'Ya está en Hilo' }]
  const built = buildReviewDocument(toIngestDocument(group), group, verdicts)
  assert.equal(built.document.registros.length, 2)
  assert.deepEqual(built.outcomes, ['nueva', 'rectificacion'])
  assert.deepEqual(built.include, { 1: false })
  assert.equal(built.document.registros[0].confianza, 'alta')
  assert.equal(built.document.registros[1].cambio, 'rectificacion')
  assert.match(built.document.registros[1].notas, /Acto existente: Triduo/)
  const parsed = parseStructuredIngest(canonicalText(built.document))
  assert.equal(parsed.errors.length, 0)
  assert.equal(parsed.document.origin, 'vigia')
  for (const record of parsed.records) assert.ok(!record.warnings.some((warning) => /Campos ignorados/.test(warning)), record.warnings.join(' '))
  assert.equal(parsed.records[1].raw.cambio, 'rectificacion')
})

test('A2 · texto canónico: el mismo documento da siempre la misma huella', () => {
  const a = { registros: [{ tipo: 'culto', fecha: '2026-12-20' }], fuente: { url: 'x', titulo: 't' } }
  const b = { fuente: { titulo: 't', url: 'x' }, registros: [{ fecha: '2026-12-20', tipo: 'culto' }] }
  assert.equal(sha256(canonicalText(a)), sha256(canonicalText(b)))
})

test('A2 · rotación de fuentes y punto de control compacto', () => {
  const sources = ['a', 'b', 'c', 'd', 'e'].map((origin) => ({ origin }))
  const names = (checkpoint, perRun) => pickBatch(sources, checkpoint, { perRun }).map((s) => s.origin)
  assert.deepEqual(names({}, 2), ['a', 'b'])
  assert.deepEqual(names({ a: { at: '2026-12-02' }, b: { at: '2026-12-01' }, c: { at: '2026-12-03' }, d: { at: '2026-12-04' } }, 3), ['e', 'b', 'a'])
  assert.deepEqual(pickBatch([], {}, { perRun: 2 }), [])
  const merged = mergeCheckpoint({ a: { h: '1' }, z: { h: '9' } }, { b: { h: '2' } }, new Set(['a', 'b']))
  assert.deepEqual(merged, { a: { h: '1' }, b: { h: '2' } })
})

test('A2 · apagado por defecto; solo «true» lo enciende', () => {
  assert.equal(watchEnabled({}), false)
  assert.equal(watchEnabled({ SOURCE_WATCH_ENABLED: '1' }), false)
  assert.equal(watchEnabled({ SOURCE_WATCH_ENABLED: 'TRUE' }), true)
})

// ── Ejecución completa con red y base simuladas ─────────────────────────────
function fakeWorld({ posts }) {
  const links = [{ url: 'https://hermandad.example/', entity_id: 'e1', entities: { name: owner.name, entity_type: 'brotherhood', status: 'published' } }]
  const client = {
    from(table) {
      assert.equal(table, 'entity_social_links')
      const chain = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, range: async () => ({ data: links, error: null }) }
      return chain
    },
  }
  const wp = posts().map((entry, index) => ({ id: index + 1, link: entry.url, date_gmt: '2026-12-12T10:00:00', title: { rendered: entry.title }, content: { rendered: entry.text } }))
  const fetchImpl = async (target) => {
    const body = target.endsWith('/robots.txt') ? 'User-agent: *\nDisallow: /privado/' : target.includes('/wp-json/') ? JSON.stringify(wp) : ''
    return { ok: Boolean(body), status: body ? 200 : 404, url: target, headers: { get: () => (target.includes('/wp-json/') ? 'application/json' : 'text/plain') }, text: async () => body }
  }
  const engineCalls = { count: 0 }
  const engine = {
    async resolveStructuredReferences() { return {} },
    async computeStructuredReview(_client, analysis) {
      engineCalls.count++
      // El besamanos del 19/12 ya está en Hilo; lo demás es nuevo.
      return { preview: { items: analysis.records.map((record, index) => ({ index, status: record.kind === 'cult' || /besamanos/i.test(record.raw?.culto || '') ? 'duplicate' : 'ready', duplicates: /besamanos/i.test(record.raw?.culto || '') ? [{ level: 'duplicate', label: 'Besamanos 19/12' }] : [] })) } }
    },
  }
  return { client, fetchImpl, engine, engineCalls }
}

async function runOnce(world, store, options = {}) {
  const { createFetcher } = await import('../lib/source-watch/run.js')
  return runSourceWatch({
    client: world.client,
    store,
    engine: world.engine,
    contract: 'hilo-cofrade/ingesta/v1',
    modelName: 'estructurado:hilo-cofrade/ingesta/v1',
    today: TODAY,
    now: new Date('2026-12-16T05:00:00Z'),
    dryRun: false,
    fetcher: createFetcher({ fetchImpl: world.fetchImpl }),
    ...options,
  })
}

test('A2 · tres ejecuciones: propone una vez, el punto de control evita releer y forzar no duplica', async () => {
  let posts = [
    post('Igualá de costaleros del palio', 'Será el viernes 9 de enero a las 21:00 horas.', 'a'),
    post('Besamanos', 'Besamanos el 19 de diciembre a las 10:00 h.', 'c'),
    post('Felicitación de Navidad', 'Feliz Navidad a todos los hermanos.', 'n'),
  ]
  const world = fakeWorld({ posts: () => posts })
  const store = memoryWatchStore()

  const first = await runOnce(world, store)
  assert.equal(first.documents.length, 1)
  assert.deepEqual(first.proposals, { nueva: 1, rectificacion: 0, cancelacion: 0, duplicado: 1 })
  assert.equal(store.state.documents[0].status, 'review')
  assert.equal(store.state.documents[0].created_by, null)
  assert.equal(store.state.documents[0].analysis.document.origin, 'vigia')
  assert.equal(store.state.audit.filter((row) => row.object_type === 'automation_run').length, 1)
  assert.equal(store.state.audit.filter((row) => row.object_type === 'document_import').length, 1)

  const second = await runOnce(world, store)
  assert.equal(second.items.sourcesUnchanged, 1)
  assert.equal(second.documents.length, 0)

  const third = await runOnce(world, store, { force: true })
  assert.equal(third.documents.length, 0)
  assert.equal(third.proposals.duplicado, 2)
  assert.equal(store.state.documents.length, 1)

  // Una rectificación publicada después sí llega, desmarcada por defecto.
  posts = [...posts, post('Igualá de costaleros del palio · nueva fecha', 'Cambio de fecha: la igualá se traslada al 16 de enero a las 21:00 horas.', 'r')]
  const world2 = fakeWorld({ posts: () => posts })
  const fourth = await runOnce(world2, store)
  assert.equal(fourth.proposals.rectificacion, 1)
  const last = store.state.documents.at(-1)
  assert.deepEqual(last.analysis.vigia.outcomes, ['rectificacion'])
  assert.deepEqual(last.application_summary.review.include, { 0: false })
})

test('A2 · la simulación no escribe nada y un fallo del motor no avanza el punto de control', async () => {
  const world = fakeWorld({ posts: () => [post('Igualá de costaleros', 'El 9 de enero a las 21:00 horas.', 'a')] })
  const store = memoryWatchStore()
  const dry = await runOnce(world, store, { dryRun: true })
  assert.equal(dry.documents.length, 1)
  assert.equal(dry.documents[0].id, null)
  assert.equal(store.state.documents.length, 0)
  assert.equal(store.state.audit.length, 0)

  const broken = { ...world, engine: { ...world.engine, computeStructuredReview: async () => { throw new Error('522 de Supabase') } } }
  const failed = await runOnce(broken, store)
  assert.equal(failed.errors.length, 1)
  assert.match(failed.errors[0], /522/)
  assert.equal(failed.checkpoint['https://hermandad.example'].h, undefined)
  assert.equal(failed.checkpoint['https://hermandad.example'].f, 1)
  const retry = await runOnce(world, store)
  assert.equal(retry.documents.length, 1)
})

test('A2 · límite de propuestas por ejecución y presupuesto de tiempo', async () => {
  const world = fakeWorld({ posts: () => [post('Igualá de costaleros', 'El 9 de enero a las 21:00 horas.', 'a')] })
  const store = memoryWatchStore()
  const limited = await runOnce(world, store, { limits: { ...WATCH_LIMITS, maxDocumentsPerRun: 0 } })
  assert.equal(limited.documents.length, 0)
  assert.match(limited.errors[0], /límite/)
  assert.deepEqual(limited.checkpoint, {})
})

// ── Ruta y vista ─────────────────────────────────────────────────────────────
test('A2 · la ruta exige CRON_SECRET, está apagada por defecto y no está programada', () => {
  const route = read('app/api/cron/source-watch/route.js')
  assert.match(route, /cronAuthorized\(request\.headers\.get\('authorization'\), process\.env\.CRON_SECRET\)/)
  assert.match(route, /if \(!dryRun && !watchEnabled\(\)\) return Response\.json\(\{ status: 'detenido' \}/)
  assert.match(route, /maxDuration = 60/)
  assert.doesNotMatch(route, /bulk_imports/)
  const vercel = JSON.parse(read('vercel.json'))
  assert.ok(!(vercel.crons || []).some((cron) => cron.path.includes('source-watch')), 'El vigía no debe programarse sin autorización')
})

test('A2 · el vigía nunca crea lotes ni publica: solo Ingesta estructurada y audit_log', () => {
  const cycle = read('lib/source-watch/cycle.js')
  assert.doesNotMatch(cycle, /from\('bulk_imports'\)/)
  assert.doesNotMatch(cycle, /from\('(events|cults|outings|crew_events)'\)/)
  assert.match(cycle, /from\('document_imports'\)\.insert/)
  assert.match(cycle, /status: 'review'|insertDocumentImport/)
})

test('A2 · vista de automatizaciones: agrupa por tarea y resume errores', () => {
  const rows = [
    { id: 1, created_at: '2026-12-16T03:37:00Z', summary: 'Purga', changed_fields: { job: 'colabora-purge', anonymized: 0, attachments: 0, attempts: 2, errors: [], durationMs: 800 } },
    { id: 2, created_at: '2026-12-16T05:00:00Z', summary: 'Vigía', changed_fields: { job: 'source-watch', errors: ['https://x: HTTP 429'], sources: { reviewed: 16, total: 48, unreachable: [{ origin: 'https://x', status: 429 }] }, proposals: { nueva: 1, rectificacion: 0, cancelacion: 0, duplicado: 5 }, documents: [{}] } },
    { id: 3, created_at: '2026-12-15T05:00:00Z', summary: 'Vigía: fallo', changed_fields: { job: 'source-watch', failed: true, errors: ['522'] } },
  ]
  const jobs = groupRunsByJob(rows)
  assert.deepEqual(jobs.map((job) => job.job), AUTOMATION_JOBS.map((job) => job.job))
  const watch = jobs.find((job) => job.job === 'source-watch')
  assert.equal(watch.last.state, 'avisos')
  assert.equal(watch.last.documents, 1)
  assert.equal(watch.failures, 1)
  assert.equal(summarizeRun(rows[0]).state, 'correcta')
  const page = read('app/panel/(protected)/datos/automatizaciones/page.js')
  assert.match(page, /requirePanelUser/)
  assert.doesNotMatch(page, /\.insert\(|\.update\(|\.delete\(/)
})
