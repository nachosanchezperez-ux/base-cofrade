// HC-VIGIA-ACTIVATION-02 · Censo en 24 h, prioridades, lugar y recorrido, avisos y pendientes de otros orígenes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import test from 'node:test'
import { WATCH_LIMITS, buildHistory, buildReviewDocument, classifyOutcome, compareWithHistory, factOf, pickBatch, sourceCoverage, sourceEntry } from '../lib/source-watch/circuit.js'
import { memoryWatchStore, runSourceWatch } from '../lib/source-watch/cycle.js'
import { classify, extractProposals, findPlace, findRoute, noticeOf, toIngestDocument } from '../lib/source-watch/extract.js'
import { readSource } from '../lib/source-watch/run.js'
import { simulateRotation } from '../lib/source-watch/simulate.js'
import { recentNotices } from '../lib/panel/automations.js'
import { buildStructuredPreview } from '../lib/ingest/structured/plan.js'

register('../scripts/structured-ingest/next-alias-hooks.mjs', import.meta.url)
const { pendingActsFrom } = await import('../lib/panel/pending-acts.js')
const { computeStructuredReview } = await import('../lib/panel/structured-ingestion.js')
const { createFakeSupabase } = await import('../scripts/structured-ingest/fake-supabase.mjs')

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const TODAY = '2026-12-26'
const HOUR = 3_600_000
const owner = { type: 'brotherhood', name: 'La Hermandad' }
const item = (title, text, extra = {}) => ({ url: 'https://h.example/p', guid: 'g', title, text, published: '2026-12-22', ...extra })
const one = (title, text, extra) => extractProposals(item(title, text, extra), owner, { today: TODAY })[0]

// ── Rotación y prioridades ──────────────────────────────────────────────────
const web = (index) => ({ origin: `https://h${String(index).padStart(3, '0')}.example`, owner: { id: `o${index}`, type: 'brotherhood', name: `H${index}` } })
const webs = (count) => Array.from({ length: count }, (_, index) => web(index))

test('Censo en 24 h · con 4 lotes diarios de 24 se leen las 83 webs cada día, también con fallos y webs prioritarias', () => {
  const sources = webs(83)
  const result = simulateRotation({ sources, runsPerDay: 4, days: 10, down: new Set(sources.slice(0, 11).map((source) => source.origin)), manual: new Set(sources.slice(11, 23).map((source) => source.origin)), hot: new Set(['o40', 'o41', 'o42']) })
  assert.ok(result.maxGapHours <= 26, `hueco máximo ${result.maxGapHours} h`)
  assert.equal(result.dailyCoverage, 1)
})

test('Censo en 24 h · con 2 lotes diarios no se llega', () => {
  assert.ok(simulateRotation({ sources: webs(83), runsPerDay: 2, days: 10 }).dailyCoverage < 0.7)
})

test('Prioridad · las webs con actos próximos usan solo las plazas libres', () => {
  const now = new Date('2026-12-26T12:00:00Z')
  const tried = (hours) => ({ h: 'x', at: TODAY, n: 1, t: new Date(now - hours * HOUR).toISOString() })
  const sources = webs(6)
  const [a, b, c, d, e, f] = sources.map((source) => source.origin)
  const checkpoint = { [a]: tried(24), [b]: tried(23), [c]: tried(6), [d]: tried(5), [e]: tried(1), [f]: tried(12) }
  const pick = (perRun, hot) => pickBatch(sources, checkpoint, { perRun, hot: new Set(hot), now, skipFresh: true }).map((source) => source.origin)
  assert.deepEqual(pick(4, ['o3', 'o4']), [a, b, d])
  assert.deepEqual(pick(2, ['o3']), [a, b])
  // A mano se completa el lote con las más antiguas.
  assert.deepEqual(pickBatch(sources, checkpoint, { perRun: 5, hot: new Set(['o3']), now }).map((source) => source.origin), [a, b, d, f, c])
})

test('Webs sin canal · se comprueban una vez por semana, no en cada vuelta', () => {
  const now = new Date('2026-12-26T12:00:00Z')
  const [a, b] = webs(2)
  const manual = (days) => ({ s: 'sin canal', t: new Date(now - days * 24 * HOUR).toISOString() })
  assert.deepEqual(pickBatch([a, b], { [a.origin]: manual(2), [b.origin]: manual(8) }, { now, skipFresh: true }), [b])
})

test('Blogger · se lee directamente su canal: dos peticiones y no cuatro', async () => {
  const asked = []
  const get = async (url) => { asked.push(url); return url.endsWith('robots.txt') ? { ok: true, status: 200, body: 'User-agent: *\nDisallow: /search' } : { ok: true, status: 200, type: 'text/xml', body: '<rss><channel><item><title>Hola</title><link>https://x.blogspot.com/p</link></item></channel></rss>' } }
  const result = await readSource({ origin: 'https://x.blogspot.com', url: 'https://x.blogspot.com/' }, { get, today: TODAY })
  assert.equal(result.channel, 'blogger')
  assert.deepEqual(asked, ['https://x.blogspot.com/robots.txt', 'https://x.blogspot.com/feeds/posts/default?alt=rss&max-results=15'])
})

test('Cobertura · cuenta las webs leídas en 24 h y las leídas alguna vez', () => {
  const [a, b, c] = webs(3)
  const { counts } = sourceCoverage([a, b, c], { [a.origin]: { h: 'x', at: TODAY, t: '2026-12-26T06:00:00Z' }, [b.origin]: { h: 'x', at: '2026-12-20', t: '2026-12-20T06:00:00Z' } }, { today: TODAY, now: new Date('2026-12-26T12:00:00Z') })
  assert.deepEqual([counts.day, counts.ever], [1, 2])
})

// ── Lugar y recorrido ───────────────────────────────────────────────────────
test('Lugar · se lee junto a la fecha y se corta antes de la hora', () => {
  assert.equal(findPlace('El viernes en la Parroquia de San Lorenzo Mártir, a las 21:00 h.'), 'Parroquia de San Lorenzo Mártir')
  assert.equal(findPlace('será en nuestra Casa Hermandad a las 21:00 horas'), 'Casa Hermandad')
  assert.equal(findPlace('en la Iglesia de San Juan y San Pablo tras la misa'), 'Iglesia de San Juan y San Pablo')
  assert.equal(findPlace('en la capilla, a las 20 h.'), '')
  assert.equal(findPlace('a las 20 h.'), '')
  assert.equal(one('Igualá del palio', 'Día 8 de enero de 2027 a las 21:00 h. en la Parroquia de San Gil.').record.lugar, 'Parroquia de San Gil')
})

test('Recorrido · solo si viene rotulado y con varias calles', () => {
  assert.equal(findRoute('Itinerario: Recaredo, Muro de los Navarros, San Esteban, Águilas y Catedral.\nMás texto'), 'Recaredo, Muro de los Navarros, San Esteban, Águilas y Catedral')
  assert.equal(findRoute('El recorrido: será precioso para todos los hermanos'), '')
})

const historyOf = (proposal) => buildHistory([{ ids: [proposal.id], facts: [factOf(proposal)] }])
const compared = (before, after) => compareWithHistory([after], historyOf(before), TODAY)[0]

test('Cambio tácito de lugar · se propone con el antes y el ahora', () => {
  const text = (place) => `Día 8 de enero de 2027 a las 21:00 h. en la ${place}.`
  const changed = compared(one('Igualá del palio', text('Parroquia de San Gil')), one('Igualá del palio', text('Casa Hermandad')))
  assert.equal(changed.change, 'rectificacion')
  assert.deepEqual(changed.diff, [{ field: 'Lugar', before: 'Parroquia de San Gil', after: 'Casa Hermandad' }])
  // Mayúsculas, tildes o un nombre más completo no son un cambio.
  assert.equal(compared(one('Igualá del palio', text('Parroquia de San Gil')), one('Igualá del palio', text('Parroquia de San Gil Abad'))).change, '')
})

test('Lugar que antes no constaba · no reabre las citas ya propuestas', () => {
  const before = one('Igualá del palio', 'Día 8 de enero de 2027 a las 21:00 h.')
  const after = compared(before, one('Igualá del palio', 'Día 8 de enero de 2027 a las 21:00 h. en la Casa Hermandad.'))
  assert.equal(after.change, '')
  assert.equal(after.id, before.id)
})

test('Cambio de recorrido · se propone con el recorrido anterior', () => {
  const text = (route) => `Será el 8 de enero de 2027 a las 18:00 h. desde la Parroquia de San Gil.\nItinerario: ${route}.`
  const changed = compared(one('Traslado del Señor', text('Feria, Relator, San Luis, Resolana')), one('Traslado del Señor', text('Feria, Correduría, Amor de Dios, Trajano')))
  assert.deepEqual(changed.diff.map((entry) => entry.field), ['Recorrido'])
  assert.match(changed.diff[0].before, /Relator/)
})

test('Revisión · hora y fecha también llevan antes y ahora, y el motivo', () => {
  const changed = compared(one('Igualá del palio', 'Día 8 de enero de 2027 a las 20:00 h.'), one('Igualá del palio', 'Día 8 de enero de 2027 a las 21:00 h.'))
  const verdict = classifyOutcome(changed, { status: 'ready', duplicates: [] })
  const built = buildReviewDocument(toIngestDocument([changed]), [changed], [verdict])
  assert.deepEqual(built.changes, { 0: { reason: 'Cambio de hora', diff: [{ field: 'Hora', before: '20:00', after: '21:00' }] } })
  const published = one('Igualá del palio', 'Día 8 de enero de 2027 a las 21:00 h.')
  const mismatch = classifyOutcome(published, { status: 'duplicate', duplicates: [{ level: 'duplicate', label: 'Igualá', time: '20:00:00' }] })
  assert.deepEqual(mismatch.diff, [{ field: 'Hora', before: '20:00', after: '21:00' }])
})

test('Suspensiones · «no se celebrará» sí; la cancela de una capilla o las obras anuladas, no', () => {
  assert.equal(classify('Informa a sus hermanos', 'El 1 de enero no se celebrará la Santa Misa ni el besamanos.').change, 'cancelacion')
  assert.equal(classify('Besamanos', 'Queda suspendido el besamanos.').change, 'cancelacion')
  assert.equal(classify('Besamanos', 'Junto a la cancela de la capilla habrá una mesa.').change, '')
  assert.equal(classify('Besamanos', 'No se suspende el besamanos por la lluvia.').change, '')
})

// ── Avisos para leer ────────────────────────────────────────────────────────
test('Avisos · música, capataces, recorrido, sede y comunicados se avisan sin inventar un registro', () => {
  const kind = (title) => noticeOf(item(title, 'Texto.'), owner, TODAY)?.k
  assert.equal(kind('La Banda de las Cigarreras acompañará al Señor en 2027'), 'musica')
  assert.equal(kind('Renovación del contrato con la Agrupación Musical Los Gitanos'), 'musica')
  assert.equal(kind('Nuevo capataz del paso de palio'), 'capataces')
  assert.equal(kind('Cambio en el itinerario del Vía Crucis'), 'recorrido')
  assert.equal(kind('Cierre temporal de la Capilla'), 'sede')
  assert.equal(kind('Comunicado de la Junta de Gobierno'), 'comunicado')
  assert.equal(kind('Aprobación del horario e itinerario del Domingo de Resurrección 2027'), 'recorrido')
  // Casos reales de las webs (26/12/2026).
  assert.equal(kind('Suspendida la Zambomba Benéfica'), 'suspension')
  assert.equal(kind('AVISO OFICIAL: SUSPENSIÓN DE LA CONVIVENCIA EN EL ROCÍO'), 'suspension')
  assert.equal(kind('REAPERTURA DEL COSTURERO DE LA HERMANDAD'), undefined)
  assert.equal(kind('Concierto de la Banda del Sol'), undefined)
  assert.equal(kind('Feliz Navidad'), undefined)
  assert.equal(noticeOf(item('Comunicado', 'x', { published: '2026-11-20' }), owner, TODAY), null)
})

function setup({ engine = {}, posts }) {
  const state = { posts }
  const client = { from() { const chain = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, range: async () => ({ data: [{ url: 'https://h.example/', entity_id: 'o1', entities: { name: 'La Hermandad', entity_type: 'brotherhood' } }], error: null }) }; return chain } }
  const fetcher = { stats: { requests: 0, bytes: 0 }, get: async (url) => url.endsWith('robots.txt') ? { ok: true, status: 200, body: '' } : { ok: true, status: 200, type: 'application/json', body: JSON.stringify(state.posts.map((post, index) => ({ id: index, link: `https://h.example/${index}`, date_gmt: '2026-12-22T10:00:00', title: { rendered: post[0] }, content: { rendered: post[1] } }))) } }
  const store = memoryWatchStore()
  let minute = 0
  const base = { resolveStructuredReferences: async () => ({}), computeStructuredReview: async (_client, analysis) => ({ preview: { items: analysis.records.map((_, index) => ({ index, status: 'ready', duplicates: [] })) } }) }
  const run = (options = {}) => runSourceWatch({ client, store, engine: { ...base, ...engine }, fetcher, today: TODAY, now: new Date(Date.parse('2026-12-26T06:00:00Z') + minute++ * 60_000), dryRun: false, contract: 'c', modelName: 'm', ...options })
  return { state, store, run }
}

test('Avisos · cada uno se comunica una sola vez, también si la web falla o cambia entre medias', async () => {
  const { state, run } = setup({ posts: [['Comunicado de la Junta de Gobierno', 'Texto']] })
  assert.equal((await run()).notices.length, 1)
  assert.equal((await run()).notices.length, 0)
  state.posts = [...state.posts, ['Nuevo capataz del paso de palio', 'Texto']]
  assert.deepEqual((await run()).notices.map((notice) => notice.k), ['capataces'])
  assert.equal((await run({ force: true })).notices.length, 0)
  assert.deepEqual(sourceEntry({ h: 'x', at: TODAY, n: 1, v: ['a'] }, { failure: 429, tried: 't' }).v, ['a'])
})

test('Webs · la que ya se leía y pierde su canal es un fallo que se reintenta, no una web sin canal', async () => {
  const { state, run } = setup({ posts: [['Hola', 'x']] })
  await run()
  state.posts = []
  const [entry] = Object.values((await run()).checkpoint)
  assert.equal(entry.f, 1)
  assert.equal(entry.s, 'sin canal')
  assert.ok(entry.h)
})

test('Avisos · el Panel los reúne sin repetir y con los más recientes primero', () => {
  const run = (created, notices) => ({ created_at: created, changed_fields: { job: 'source-watch', notices } })
  const list = recentNotices([run('2026-12-26T05:00:00Z', [{ i: 'b', d: '2026-12-25' }]), run('2026-12-25T05:00:00Z', [{ i: 'a', d: '2026-12-24' }, { i: 'b', d: '2026-12-25' }]), run('2026-12-01T05:00:00Z', [{ i: 'z', d: '2026-12-01' }])], new Date('2026-12-26T12:00:00Z'))
  assert.deepEqual(list.map((notice) => notice.i), ['b', 'a'])
})

// ── Una convocatoria, un solo origen ────────────────────────────────────────
const B = '11111111-1111-4111-8111-111111111111'
const record = (extra = {}) => ({ index: 0, kind: 'iguala', brotherhood: 'La Hermandad', date: '2027-01-08', subtype: 'iguala', steps: [], foremen: [], errors: [], warnings: [], raw: {}, ...extra })
const key = buildStructuredPreview({ parsed: { records: [record()] } }).references[0].key
const resolutions = { [key]: { key, type: 'brotherhood', name: 'La Hermandad', defaultId: B, candidates: [{ id: B, name: 'La Hermandad' }] } }

test('Pendientes · se reconocen en Ingesta (cualquier asistente), en lotes de Dot o Work y en Colabora', () => {
  const acts = pendingActsFrom({
    today: TODAY,
    imports: [{ id: 'doc1', source_title: 'Work · Igualás', origin: 'work', records: [record()], resolutions }],
    batches: [{ id: 'lote1', label: 'Lote de Dot' }],
    items: [
      { import_id: 'lote1', table_name: 'outings', record: { data: { outing_date: '2027-02-15', outing_type: 'Vía Crucis', brotherhood_entity_id: B } } },
      { import_id: 'lote1', table_name: 'cults', record: { id: 'c1', cult_type: 'Triduo', brotherhood_entity_id: B } },
      { import_id: 'lote1', table_name: 'cult_occurrences', record: { data: { cult_id: 'c1', start_date: '2027-01-14', end_date: '2027-01-16' } } },
      { import_id: 'lote1', table_name: 'events', record: { data: { event_category: 'historical', event_date: '1977-04-08', brotherhood_entity_id: B } } },
    ],
    contributions: [{ id: 'ap1', title: 'Igualá', entity_id: B, category: 'igualas', payload: { fields: { crew_kind: 'iguala', date: '2027-01-08' } } }],
  })
  assert.deepEqual(acts.map((act) => [act.kind, act.brotherhood === B, act.date, act.href]), [
    ['iguala', true, '2027-01-08', '/panel/datos/ingestion/estructurada/doc1'],
    ['procesion', true, '2027-02-15', '/panel/datos/importar/lote1'],
    ['culto', true, '2027-01-14', '/panel/datos/importar/lote1'],
    ['iguala', true, '2027-01-08', '/panel/aportaciones?id=ap1'],
  ])
})

test('Pendientes · el motor avisa a cualquier origen, y un documento no choca consigo mismo ni con su lote', async () => {
  const client = createFakeSupabase({})
  const pending = pendingActsFrom({ today: TODAY, imports: [{ id: 'doc1', source_title: 'Work · Igualás', origin: 'work', records: [record()], resolutions }] })
  const analysis = { document: { source: { url: 'https://h.example' } }, records: [record()], resolutions }
  const options = { certify: false, now: new Date('2026-12-26T12:00:00Z'), pending }
  const other = (await computeStructuredReview(client, analysis, {}, options)).preview.items[0]
  assert.equal(other.status, 'possible')
  assert.match(other.duplicates[0].label, /Pendiente en Ingesta/)
  assert.equal((await computeStructuredReview(client, analysis, {}, { ...options, exclude: { importId: 'doc1' } })).preview.items[0].status, 'ready')
})

test('Pendientes · otro día, otra Hermandad u otro paso no son la misma convocatoria', () => {
  const act = { kind: 'iguala', brotherhood: B, bands: [], date: '2027-01-08', end: '2027-01-08', type: 'iguala', steps: ['p1'], label: 'x', href: '' }
  const status = (rec, pending) => buildStructuredPreview({ parsed: { records: [rec] }, resolutions, existing: { pending } }).items[0].status
  assert.equal(status(record(), [act]), 'possible')
  assert.equal(status(record({ date: '2027-01-09' }), [act]), 'ready')
  assert.equal(status(record(), [{ ...act, brotherhood: 'otra' }]), 'ready')
  assert.equal(status(record({ subtype: 'ensayo' }), [act]), 'ready')
})

test('Vigía · lo que ya está pendiente por otra vía no se propone, pero se vuelve a mirar si se descarta', async () => {
  let pending = true
  const { store, run } = setup({ posts: [['Igualá del palio', 'Día 8 de enero de 2027 a las 21:00 h.']], engine: {
    loadPendingActs: async () => (pending ? ['algo'] : []),
    computeStructuredReview: async (_client, _analysis, _decisions, options) => ({ preview: { items: [{ index: 0, status: options.pending.length ? 'possible' : 'ready', duplicates: options.pending.length ? [{ level: 'possible', pending: true, label: 'Pendiente en Colabora: Igualá' }] : [] }] } }),
  } })
  const first = await run()
  assert.equal(first.documents.length, 0)
  assert.equal(first.items.pending, 1)
  pending = false
  assert.equal((await run()).documents.length, 1)
  assert.equal(store.state.documents.length, 1)
})

test('Prioridades · si no se pueden leer, el vigía sigue con la rotación normal y lo anota', async () => {
  const { run } = setup({ posts: [['Hola', 'x']], engine: { loadUpcomingOwners: async () => { throw new Error('caída') } } })
  const summary = await run()
  assert.equal(summary.sources.reviewed, 1)
  assert.match(summary.errors[0], /caída/)
})

// ── Panel y límites ─────────────────────────────────────────────────────────
test('Límites · 24 webs por lote y la ruta programada no relee webs recién leídas', () => {
  assert.equal(WATCH_LIMITS.sourcesPerRun, 24)
  assert.match(read('app/api/cron/source-watch/route.js'), /skipFresh: true/)
  assert.doesNotMatch(read('vercel.json'), /source-watch/)
})

test('Bandeja · la revisión enseña antes, ahora y motivo, y excluye su propio documento', () => {
  const page = read('app/panel/(protected)/datos/ingestion/estructurada/[id]/page.js')
  assert.match(page, /exclude: \{ importId: row\.id/)
  assert.match(page, /vigia\?\.changes\?\.\[item\.index\]/)
  assert.match(read('app/panel/(protected)/datos/ingestion/estructurada/[id]/StructuredReview.js'), /<th[^>]*>Antes<\/th>/)
})
