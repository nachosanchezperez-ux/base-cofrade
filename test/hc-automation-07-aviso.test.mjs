import assert from 'node:assert/strict'
import test from 'node:test'
import { extractProposal } from '../lib/source-watch/extract.js'
import { memoryWatchStore, runSourceWatch } from '../lib/source-watch/cycle.js'

const today = '2026-12-19'
const owner = { type: 'brotherhood', name: 'Hermandad de prueba' }
const post = { title: 'Igualá del paso de palio', url: 'https://demo.example/iguala', published: '2026-12-17' }
const initial = 'Día 8 de enero de 2027 a las 20:00 horas.'
const corrected = 'Cambio de hora. Día 8 de enero de 2027 a las 21:00 horas.'
const cancelled = 'Se suspende. Día 8 de enero de 2027 a las 20:00 horas.'
const proposal = (text, fields = {}) => extractProposal({ ...post, text, ...fields }, owner, { today })

test('Vigía · conserva la identidad original y distingue cada aviso en la misma URL', () => {
  const first = proposal(initial)
  assert.equal(first.id, '109e5b5bd24ffa76')
  const ids = [
    first.id,
    proposal(corrected).id,
    proposal(corrected.replace('21:00', '22:00')).id,
    proposal(cancelled).id,
    proposal('Nuevo horario. Día 8 de enero de 2027 a las 20:00 horas.').id,
  ]
  assert.equal(new Set(ids).size, ids.length)
  const rss = proposal('Nuevo horario. Día 8 de enero de 2027 a las 21.00 horas.', {
    url: 'https://www.demo.example/iguala/?utm_source=rss#noticia', guid: 'rss:12',
  })
  assert.equal(proposal(corrected, { guid: 'wp:12' }).id, rss.id)
})

test('Vigía · una rectificación de la fecha fin de un culto crea una nueva versión', () => {
  const fields = { title: 'Solemne Triduo', url: 'https://demo.example/triduo' }
  const short = proposal('Rectificación. Del 8 al 10 de enero de 2027 a las 20:00 h.', fields)
  const long = proposal('Rectificación. Del 8 al 11 de enero de 2027 a las 20:00 h.', fields)
  assert.equal(short.record.fecha_inicio, long.record.fecha_inicio)
  assert.notEqual(short.record.fecha_fin, long.record.fecha_fin)
  assert.notEqual(short.id, long.id)
})

// Simulación local de extremo a extremo desde el lector hasta la cola de revisión.
function fixture() {
  const store = memoryWatchStore()
  const links = [{ url: 'https://demo.example/', entity_id: 'e1', entities: { name: owner.name, entity_type: owner.type, status: 'published' } }]
  const client = {
    from(table) {
      assert.equal(table, 'entity_social_links')
      const q = { select: () => q, eq: () => q, in: () => q, order: () => q, range: async () => ({ data: links }) }
      return q
    },
  }
  const engine = {
    async resolveStructuredReferences() { return {} },
    async computeStructuredReview() {
      const status = store.state.documents.length ? 'duplicate' : 'ready'
      return { preview: { items: [{ index: 0, status }] } }
    },
  }
  const run = (text, options = {}) => {
    const wp = [{ id: 12, link: post.url, date_gmt: '2026-12-17T10:00:00', title: { rendered: post.title }, content: { rendered: text } }]
    const fetcher = {
      async get(url) {
        if (url.endsWith('/robots.txt')) return { ok: true, body: 'User-agent: *' }
        assert.match(url, /wp-json/)
        return { ok: true, type: 'application/json', body: JSON.stringify(wp) }
      },
    }
    return runSourceWatch({ client, store, engine, fetcher, today, dryRun: false, ...options })
  }
  return { store, run }
}

test('Vigía · cada aviso pasa una sola vez a revisión, desmarcado incluso con coincidencia del motor', async () => {
  const { store, run } = fixture()
  assert.equal((await run(initial)).proposals.nueva, 1)
  assert.equal((await run(initial)).documents.length, 0)
  assert.equal((await run(corrected, { dryRun: true })).proposals.rectificacion, 1)
  assert.equal(store.state.documents.length, 1)
  for (const [text, outcome] of [
    [corrected, 'rectificacion'],
    [corrected.replace('21:00', '22:00'), 'rectificacion'],
    [cancelled, 'cancelacion'],
    ['Nueva fecha. Día 9 de enero de 2027 a las 20:00 horas.', 'rectificacion'],
  ]) {
    const result = await run(text)
    assert.deepEqual(result.errors, [])
    assert.equal(result.proposals[outcome], 1)
    assert.equal(result.proposals.nueva, 0)
    assert.equal(result.documents.length, 1)
    const row = store.state.documents.at(-1)
    assert.equal(row.status, 'review')
    assert.deepEqual(row.analysis.vigia.outcomes, [outcome])
    assert.equal(row.analysis.records[0].raw.cambio, outcome)
    assert.deepEqual(row.application_summary.review.include, { 0: false })
    assert.equal((await run(text)).documents.length, 0)
    const replay = await run(text, { force: true })
    assert.equal(replay.proposals.duplicado, 1)
    assert.equal(replay.documents.length, 0)
  }
  assert.equal(store.state.documents.length, 5)
  assert.equal((await store.knownProposalIds()).size, 5)
  assert.ok(store.state.documents.every(row => row.status === 'review'))
})
