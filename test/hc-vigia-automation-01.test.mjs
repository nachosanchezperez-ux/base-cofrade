// HC-VIGIA-AUTOMATION-01 · Rotación, idempotencia, concurrencia y parada del Vigía.
import assert from 'node:assert/strict'
import test from 'node:test'
import { WATCH_LIMITS, pickBatch, sourceCoverage, uuidFrom } from '../lib/source-watch/circuit.js'
import { memoryWatchStore, runSourceWatch, supabaseWatchStore } from '../lib/source-watch/cycle.js'
import { eventKeys, extractProposals } from '../lib/source-watch/extract.js'
import { detectChanges, loadWatchSources, readSource, readSources } from '../lib/source-watch/run.js'

const TODAY = '2026-12-26'
const at = (minute) => new Date(Date.parse('2026-12-26T05:00:00Z') + minute * 60_000)
const origins = (count, prefix = 'h') => Array.from({ length: count }, (_, index) => `https://${prefix}${String(index).padStart(3, '0')}.example`)

// Mundo simulado: cada web publica por la API de WordPress; sin red real.
function world({ sources, posts = {}, down = new Set(), engine, clock } = {}) {
  const state = { sources: [...sources], posts, down, hits: {} }
  const client = {
    from() {
      const chain = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain,
        range: async (from, to) => ({ data: state.sources.map((origin) => ({ url: `${origin}/`, entity_id: origin, entities: { name: `Hermandad ${origin}`, entity_type: 'brotherhood', status: 'published' } })).slice(from, to + 1), error: null }) }
      return chain
    },
  }
  const fetcher = {
    stats: { requests: 0, bytes: 0 },
    async get(url) {
      const origin = new URL(url).origin
      if (url.endsWith('/robots.txt')) { state.hits[origin] = (state.hits[origin] || 0) + 1; clock?.() }
      if (state.down.has(origin)) return { ok: false, status: 'timeout', body: '' }
      if (url.endsWith('/robots.txt')) return { ok: true, status: 200, body: 'User-agent: *' }
      const list = state.posts[origin] || [{ title: 'Felicitación', text: 'Feliz Navidad' }]
      return { ok: true, status: 200, type: 'application/json', body: JSON.stringify(list.map((post, index) => ({ id: index + 1, link: post.url || `${origin}/p${index + 1}`, date_gmt: '2026-12-20T10:00:00', title: { rendered: post.title }, content: { rendered: post.text } }))) }
    },
  }
  const defaultEngine = {
    async resolveStructuredReferences() { return {} },
    async computeStructuredReview(_client, analysis) { return { preview: { items: analysis.records.map((_, index) => ({ index, status: 'ready', duplicates: [] })) } } },
  }
  const run = (store, options = {}) => runSourceWatch({ client, store, engine: engine || defaultEngine, fetcher, today: TODAY, dryRun: false, contract: 'c', modelName: 'm', limits: { ...WATCH_LIMITS, sourcesPerRun: 16 }, ...options })
  return { state, run, client }
}

// ── Rotación ────────────────────────────────────────────────────────────────
for (const [total, runs] of [[48, 3], [83, 6], [100, 7], [200, 13]]) {
  test(`Rotación · ${total} webs se revisan todas en ${runs} lotes de 16`, async () => {
    const { state, run } = world({ sources: origins(total) })
    const store = memoryWatchStore()
    for (let index = 0; index < runs; index++) await run(store, { now: at(index) })
    assert.equal(Object.keys(state.hits).length, total)
    // Y la vuelta siguiente vuelve a empezar por la que lleva más tiempo sin revisarse.
    const { checkpoint } = await store.loadCheckpoint()
    assert.equal(Object.keys(checkpoint).length, total)
  })
}

test('Rotación · las altas intercaladas en el censo durante un ciclo no saltan ninguna web', async () => {
  const { state, run } = world({ sources: origins(48) })
  const store = memoryWatchStore()
  await run(store, { now: at(0) })
  // Igual que el 21/12: entran webs nuevas por delante del cursor alfabético.
  state.sources = [...origins(35, 'a'), ...origins(48)].sort()
  for (let index = 1; index < 6; index++) await run(store, { now: at(index) })
  assert.equal(Object.keys(state.hits).length, 83)
  assert.ok(Object.values(state.hits).reduce((sum, hits) => sum + hits, 0) <= 96)
})

test('Rotación · una web dada de baja sale del punto de control sin mover a las demás', async () => {
  const { state, run } = world({ sources: origins(20) })
  const store = memoryWatchStore()
  await run(store, { now: at(0) })
  state.sources = origins(20).slice(5)
  const second = await run(store, { now: at(1) })
  assert.ok(origins(20).slice(16).every((origin) => state.hits[origin] === 1))
  assert.equal(second.checkpoint[origins(20)[0]], undefined)
})

test('Reintentos · un fallo temporal se repite en el lote siguiente; uno persistente no acapara la rotación', async () => {
  const sources = origins(48)
  const { state, run } = world({ sources, down: new Set([sources[0], sources[1]]) })
  const store = memoryWatchStore()
  const first = await run(store, { now: at(0) })
  assert.equal(first.checkpoint[sources[0]].f, 1)
  state.down.delete(sources[0])
  const second = await run(store, { now: at(1) })
  assert.equal(second.checkpoint[sources[0]].f, undefined)
  assert.equal(second.checkpoint[sources[0]].at, TODAY)
  assert.equal(second.checkpoint[sources[1]].f, 2)
  await run(store, { now: at(2) })
  assert.equal(state.hits[sources[1]], 3)
  await run(store, { now: at(3) })
  assert.equal(state.hits[sources[1]], 3) // ya espera su turno normal
  assert.equal(Object.keys(state.hits).length, 48)
})

test('Reintentos · un fallo conserva la última lectura correcta; «solo fallidas» no toca las demás', async () => {
  const sources = origins(6)
  const { state, run } = world({ sources })
  const store = memoryWatchStore()
  const ok = await run(store, { now: at(0) })
  state.down.add(sources[2])
  const failed = await run(store, { now: at(1) })
  assert.equal(failed.checkpoint[sources[2]].h, ok.checkpoint[sources[2]].h)
  state.down.clear()
  const hits = { ...state.hits }
  const retry = await run(store, { now: at(2), onlyFailed: true })
  assert.equal(retry.sources.reviewed, 1)
  assert.equal(state.hits[sources[2]], hits[sources[2]] + 1)
  assert.equal(state.hits[sources[0]], hits[sources[0]])
})

test('Tiempo agotado · lo no leído queda el primero de la ejecución siguiente', async () => {
  const realNow = Date.now
  let skew = 0
  Date.now = () => realNow() + skew
  try {
    const { state, run } = world({ sources: origins(16), clock: () => { skew += 3_000 } })
    const store = memoryWatchStore()
    const first = await run(store, { now: at(0) })
    assert.ok(first.sources.reviewed < 16)
    assert.equal(first.sources.deferred, 16 - first.sources.reviewed)
    await run(store, { now: at(1) })
    assert.equal(Object.keys(state.hits).length, 16)
  } finally { Date.now = realNow }
})

test('pickBatch · las ejecuciones antiguas, sin hora de intento, siguen valiendo', () => {
  const sources = origins(3).map((origin) => ({ origin }))
  const batch = pickBatch(sources, { [sources[0].origin]: { h: 'x', at: '2026-12-17', n: 1 } }, { perRun: 2 })
  assert.deepEqual(batch.map((source) => source.origin), [sources[1].origin, sources[2].origin])
})

test('Lectura · un 429 o un 5xx del canal es un fallo temporal, no «sin canal»', async () => {
  const get = async (url) => url.endsWith('/robots.txt') ? { ok: true, status: 200, body: '' }
    : /wp-json|feed/.test(url) ? { ok: false, status: 429, body: '' } : { ok: true, status: 200, body: '<html></html>', finalUrl: url }
  const result = await readSource({ origin: 'https://x.example', url: 'https://x.example/' }, { get, today: TODAY })
  assert.equal(result.status, 'inaccesible (HTTP 429)')
  assert.equal(result.httpStatus, 429)
})

test('Lectura · una web colgada no detiene a las demás ni gasta más de dos esperas', async () => {
  const done = []
  let waits = 0
  const get = async (url) => {
    const slow = url.startsWith('https://h000')
    if (slow && !url.endsWith('/robots.txt')) { waits++; await new Promise((resolve) => setTimeout(resolve, 60)); return { ok: false, status: 'timeout', body: '' } }
    if (url.endsWith('/robots.txt')) { done.push(new URL(url).host); return { ok: true, status: 200, body: '' } }
    return { ok: true, status: 200, type: 'application/json', body: JSON.stringify([{ id: 1, link: url, title: { rendered: 'x' } }]) }
  }
  const started = Date.now()
  const pending = readSources(origins(12).map((origin) => ({ origin, url: `${origin}/` })), { get, today: TODAY })
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.equal(done.length, 12)
  const read = await pending
  assert.deepEqual(read.map((source) => source.origin), origins(12))
  assert.equal(read[0].status, 'inaccesible (timeout)')
  assert.equal(waits, 2)
  assert.ok(Date.now() - started < 1000)
})

test('Cobertura · revisadas, fallidas, atrasadas, pendientes y sin canal', () => {
  const sources = origins(5).map((origin) => ({ origin, owner: { name: origin } }))
  const [ok, failed, late, , manual] = origins(5)
  const coverage = sourceCoverage(sources, {
    [ok]: { h: 'a', at: '2026-12-25', t: '2026-12-25T05:00:00Z' },
    [failed]: { h: 'a', at: '2026-12-25', t: '2026-12-26T05:00:00Z', f: 2, s: '500' },
    [late]: { h: 'a', at: '2026-12-01', t: '2026-12-01T05:00:00Z' },
    [manual]: { t: '2026-12-25T05:00:00Z', s: 'sin canal' },
  }, { today: TODAY })
  const { day, ever, ...counts } = coverage.counts
  assert.deepEqual(counts, { total: 5, revisada: 1, fallida: 1, atrasada: 1, pendiente: 1, manual: 1 })
  assert.equal(ever, 3)
})

// ── Identidad y versiones ───────────────────────────────────────────────────
const [WEB] = origins(1)
const iguala = (text, title = 'Igualá del paso de palio') => [{ title, text, url: `${WEB}/iguala` }]
const setup = (options = {}) => {
  const w = world({ sources: [WEB], ...options })
  const store = memoryWatchStore()
  let minute = 0
  return { store, read: (posts, extra = {}) => { w.state.posts[WEB] = posts; return w.run(store, { now: at(minute++), ...extra }) } }
}

test('Identidad · las citas aplicadas en producción conservan su identificador', () => {
  const raw = { hora: '21:00', paso: 'Paso de Misterio', tipo: 'iguala', fecha: '2027-01-08', subtipo: 'iguala', fuente_url: 'https://jesusdespojado.org/2026/12/17/calendario-de-igualas-y-ensayos-de-costaleros-para-2027/' }
  assert.equal(eventKeys(raw).event, 'babe2935221638d5')
})

test('Cambio tácito de hora · llega una vez, desmarcado y con el dato anterior', async () => {
  const { store, read } = setup()
  await read(iguala('Día 8 de enero de 2027 a las 20:00 horas.'))
  const changed = await read(iguala('Día 8 de enero de 2027 a las 21:00 horas.'))
  assert.equal(changed.proposals.rectificacion, 1)
  const row = store.state.documents.at(-1)
  assert.deepEqual(row.application_summary.review.include, { 0: false })
  assert.match(row.analysis.records[0].raw.notas, /20:00/)
  assert.equal((await read(iguala('Día 8 de enero de 2027 a las 21:00 horas.'), { force: true })).documents.length, 0)
  // Vuelve a la hora inicial y otra vez a la segunda: son versiones distintas.
  assert.equal((await read(iguala('Día 8 de enero de 2027 a las 20:00 horas.'))).proposals.rectificacion, 1)
  assert.equal((await read(iguala('Día 8 de enero de 2027 a las 21:00 horas.'))).proposals.rectificacion, 1)
  assert.equal(store.state.documents.length, 4)
})

test('Cambio tácito de fecha · se vincula al acto anterior en vez de crear otra alta', async () => {
  const { store, read } = setup()
  await read(iguala('Día 8 de enero de 2027 a las 20:00 horas.'))
  const moved = await read(iguala('Día 15 de enero de 2027 a las 20:00 horas.'))
  assert.equal(moved.proposals.rectificacion, 1)
  assert.equal(moved.proposals.nueva, 0)
  const row = store.state.documents.at(-1)
  assert.match(row.analysis.records[0].raw.notas, /2027-01-08/)
  assert.equal(row.analysis.vigia.facts[0].p, store.state.documents[0].analysis.vigia.facts[0].e)
  assert.equal((await read(iguala('Día 15 de enero de 2027 a las 20:00 horas.'), { force: true })).documents.length, 0)
})

test('Una cita añadida a un calendario que conserva las demás es un alta, no un cambio de fecha', async () => {
  const { read } = setup()
  const title = 'Ensayos de costaleros'
  await read(iguala('Primer ensayo: 8 de enero de 2027 a las 20:00 horas.', title))
  const added = await read(iguala('Primer ensayo: 8 de enero de 2027 a las 20:00 horas. Segundo ensayo: 15 de enero de 2027 a las 20:00 horas.', title))
  assert.deepEqual([added.proposals.nueva, added.proposals.rectificacion, added.proposals.duplicado], [1, 0, 1])
})

test('Una cita que ya pasó no convierte la siguiente en cambio de fecha', async () => {
  const { read } = setup()
  const title = 'Ensayos de costaleros'
  await read(iguala('Ensayo: 8 de enero de 2027 a las 20:00 horas.', title))
  const later = await read(iguala('Ensayo: 15 de enero de 2027 a las 20:00 horas.', title), { today: '2027-01-10' })
  assert.equal(later.proposals.nueva, 1)
})

test('Quitar la palabra «cambio» del aviso no lo convierte en un alta', async () => {
  const { read } = setup()
  await read(iguala('Cambio de hora. Día 8 de enero de 2027 a las 21:00 horas.'))
  const plain = await read(iguala('Día 8 de enero de 2027 a las 21:00 horas.'))
  assert.equal(plain.documents.length, 0)
  assert.equal(plain.proposals.duplicado, 1)
})

test('Un extracto sin hora no se toma por cambio; completar la hora que faltaba sí se propone', async () => {
  const one = setup()
  await one.read(iguala('Día 8 de enero de 2027 a las 20:00 horas.'))
  assert.equal((await one.read(iguala('Día 8 de enero de 2027.'))).documents.length, 0)
  const two = setup()
  await two.read(iguala('Día 8 de enero de 2027.'))
  const completed = await two.read(iguala('Día 8 de enero de 2027 a las 20:00 horas.'))
  assert.equal(completed.proposals.rectificacion, 1)
  assert.match(two.store.state.documents.at(-1).analysis.records[0].raw.notas, /[Cc]ompleta/)
})

test('Contradicción con lo publicado · otra hora en Hilo abre una comparación, no se descarta', async () => {
  const engine = {
    async resolveStructuredReferences() { return {} },
    async computeStructuredReview() { return { preview: { items: [{ index: 0, status: 'duplicate', duplicates: [{ level: 'duplicate', label: 'Igualá · 2027-01-08', time: '20:00:00' }] }] } } },
  }
  const { store, read } = setup({ engine })
  const same = setup({ engine })
  assert.equal((await same.read(iguala('Día 8 de enero de 2027 a las 20:00 horas.'))).proposals.duplicado, 1)
  const result = await read(iguala('Día 8 de enero de 2027 a las 21:00 horas.'))
  assert.equal(result.proposals.rectificacion, 1)
  assert.match(store.state.documents[0].analysis.records[0].raw.notas, /20:00/)
  assert.equal((await read(iguala('Día 8 de enero de 2027 a las 21:00 horas.'), { force: true })).documents.length, 0)
})

test('Dos cuadrillas en la misma publicación: cambia una y la otra no se toca', async () => {
  const { store, read } = setup()
  const text = (palio) => `IGUALÁS Paso de Misterio: viernes 8 de enero de 2027, a las 21:00 h. Paso de Palio: viernes 15 de enero de 2027, a las ${palio} h.`
  assert.equal((await read(iguala(text('21:00'), 'Igualás de costaleros'))).proposals.nueva, 2)
  const changed = await read(iguala(text('20:30'), 'Igualás de costaleros'))
  assert.deepEqual([changed.proposals.rectificacion, changed.proposals.duplicado], [1, 1])
  assert.match(store.state.documents.at(-1).analysis.records[0].raw.paso, /Palio/)
})

test('Hora relativa a la misa · no se inventa una hora', () => {
  const [proposal] = extractProposals({ url: `${WEB}/b`, title: 'Besamanos', text: 'Besamanos el 8 de enero de 2027 al término de la misa.', published: '2026-12-20' }, { type: 'brotherhood', name: 'H' }, { today: TODAY })
  assert.equal(proposal.record.hora, undefined)
})

// ── Concurrencia, interrupciones y parada ───────────────────────────────────
test('Dos ejecuciones simultáneas · una sola propuesta y ningún punto de control perdido', async () => {
  const sources = origins(32)
  const { run } = world({ sources, posts: { [sources[0]]: [{ title: 'Igualá del palio', text: 'Día 8 de enero de 2027 a las 20:00 horas.' }] } })
  const store = memoryWatchStore()
  await Promise.all([run(store, { now: at(0) }), run(store, { now: at(0), limits: { sourcesPerRun: 20, timeBudgetMs: 45_000, maxDocumentsPerRun: 12 } })])
  assert.equal(store.state.documents.length, 1)
  assert.equal(store.state.audit.filter((row) => row.object_type === 'automation_run').length, 2)
  assert.equal(Object.keys((await store.loadCheckpoint()).checkpoint).length, 20)
})

test('Ejecución interrumpida tras guardar la propuesta · la siguiente no la duplica', async () => {
  const { run } = world({ sources: [WEB], posts: { [WEB]: iguala('Día 8 de enero de 2027 a las 20:00 horas.') } })
  const store = memoryWatchStore()
  const insertAudit = store.insertAudit
  store.insertAudit = async () => { throw new Error('corte') }
  await assert.rejects(run(store, { now: at(0) }), /corte/)
  store.insertAudit = insertAudit
  const second = await run(store, { now: at(1) })
  assert.equal(second.documents.length, 0)
  assert.equal(store.state.documents.length, 1)
})

test('Parada · con el vigía en pausa no se lee ninguna web ni se escribe; simular sigue disponible', async () => {
  const { state, run } = world({ sources: [WEB] })
  const store = memoryWatchStore()
  store.state.audit.push({ object_type: 'automation_control', changed_fields: { job: 'source-watch', paused: true } })
  await assert.rejects(run(store), (error) => error.code === 'watch-paused')
  assert.deepEqual(state.hits, {})
  await run(store, { dryRun: true })
  assert.equal(store.state.audit.length, 1)
  store.state.audit.push({ object_type: 'automation_control', changed_fields: { job: 'source-watch', paused: false } })
  await run(store)
  assert.equal(store.state.audit.length, 3)
})

// ── Supabase: paginación y restricciones ────────────────────────────────────
test('Paginación · censo e historial de más de 1.000 filas se leen completos', async () => {
  const links = origins(1205).map((origin) => ({ url: `${origin}/`, entity_id: origin, entities: { name: origin, entity_type: 'brotherhood' } }))
  const table = (rows) => ({ from() {
    const chain = { select: () => chain, eq: () => chain, in: () => chain, gte: () => chain, order: () => chain, range: async (from, to) => ({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null }) }
    return chain
  } })
  assert.equal((await loadWatchSources(table(links))).length, 1205)
  const rows = Array.from({ length: 2300 }, (_, index) => ({ id: String(index), ids: [`p${index}`], facts: [] }))
  assert.equal((await supabaseWatchStore(table(rows), { modelName: 'm' }).loadHistory()).ids.size, 2300)
})

test('Supabase · la clave repetida se reconoce y un fallo del registro no pasa en silencio', async () => {
  const client = (error) => ({ from: () => ({ insert: () => ({ error, select: () => ({ single: async () => ({ data: null, error }) }), then: (resolve) => resolve({ error }) }) }) })
  const repeated = supabaseWatchStore(client({ code: '23505', message: 'duplicate key' }), { modelName: 'm' })
  assert.equal(await repeated.insertDocumentImport({}), null)
  assert.equal(await repeated.insertAudit([{}]), false)
  await assert.rejects(supabaseWatchStore(client({ code: '500', message: 'caída' }), { modelName: 'm' }).insertAudit([{}]), /caída/)
  assert.match(uuidFrom('a', 'b'), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('Piloto · dos webs de WordPress con el mismo número de entrada no se confunden', () => {
  const [a, b] = origins(2)
  const read = [a, b].map((origin) => ({ origin, owner: { type: 'brotherhood', name: origin }, items: [{ guid: 'wp:12', url: `${origin}/p`, title: `Noticia ${origin}`, text: 'x', published: TODAY }] }))
  const first = detectChanges(read, {}, { today: TODAY })
  assert.deepEqual(detectChanges(read, first.nextState, { today: TODAY }).counts, { items: 2, new: 0, modified: 0, unchanged: 2 })
})
