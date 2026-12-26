// HC-AUTOMATION-06 · Precisión del vigía: un acto «parecido» ya publicado no se
// incorpora por defecto, y una fuente que solo da detecciones dudosas no abre
// propuesta (caso real: la mudá de Jesús Despojado publicada como «Tercer
// ensayo y mudá»; dos falsos positivos de La Macarena deducidos del cuerpo).
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReviewDocument, classifyOutcome, runSummaryLine } from '../lib/source-watch/circuit.js'
import { extractProposals, toIngestDocument } from '../lib/source-watch/extract.js'
import { memoryWatchStore, runSourceWatch } from '../lib/source-watch/cycle.js'
import { createFetcher } from '../lib/source-watch/run.js'

const TODAY = '2026-12-18'
const owner = { id: 'e1', type: 'brotherhood', name: 'Hermandad de Prueba' }
const post = (title, text, guid = title) => ({ url: `https://hermandad.example/${encodeURIComponent(guid)}`, guid, title, text, published: '2026-12-17' })
const group = (...posts) => posts.flatMap((entry) => extractProposals(entry, owner, { today: TODAY })).map((proposal) => ({ ...proposal, origin: 'https://hermandad.example' }))

test('A6 · posible duplicado: se revisa como nueva, con su motivo, pero desmarcada', () => {
  const verdict = classifyOutcome({ id: 'm', change: '' }, { status: 'possible', duplicates: [{ label: 'Tercer ensayo y mudá del paso de palio · 2027-02-21 (Ensayo)' }] })
  assert.deepEqual(verdict, { outcome: 'nueva', possible: true, reason: 'Posible duplicado: Tercer ensayo y mudá del paso de palio · 2027-02-21 (Ensayo)' })
  const proposals = group(post('Igualá de costaleros', 'Igualá el viernes 8 de enero a las 21:00 h. Mudá: domingo 21 de febrero.'))
  assert.equal(proposals.length, 2)
  const built = buildReviewDocument(toIngestDocument(proposals), proposals, [{ outcome: 'nueva', reason: '' }, verdict])
  assert.deepEqual(built.include, { 1: false })
  assert.equal(built.onlyDoubtful, false)
  assert.match(built.document.registros[1].notas, /Posible duplicado/)
})

test('A6 · solo dudosas (confianza baja o posible duplicado): no abre propuesta; un cambio sí la abre', () => {
  const low = group(post('Anuario de la hermandad', 'Se presentó el anuario. El traslado será el viernes 18 de diciembre en la casa hermandad.'))
  assert.equal(low.length, 1)
  assert.equal(low[0].confidence, 'baja')
  assert.equal(buildReviewDocument(toIngestDocument(low), low, [{ outcome: 'nueva', reason: '' }]).onlyDoubtful, true)
  const iguala = group(post('Igualá de costaleros', 'Igualá el viernes 8 de enero a las 21:00 h.'))
  assert.equal(buildReviewDocument(toIngestDocument(iguala), iguala, [{ outcome: 'nueva', possible: true, reason: 'Posible duplicado: x' }]).onlyDoubtful, true)
  assert.equal(buildReviewDocument(toIngestDocument(iguala), iguala, [{ outcome: 'rectificacion', reason: 'Acto existente: x' }]).onlyDoubtful, false)
  assert.equal(buildReviewDocument(toIngestDocument(iguala), iguala, [{ outcome: 'duplicado', reason: '' }]).onlyDoubtful, false)
})

test('A6 · ejecución: la fuente con solo dudosas se cuenta, no crea documento y el resumen lo dice', async () => {
  const posts = [post('Anuario de la hermandad', 'Se presentó el anuario. El traslado será el viernes 18 de diciembre en la casa hermandad.', 'n1')]
  const links = [{ url: 'https://hermandad.example/', entity_id: 'e1', entities: { name: owner.name, entity_type: 'brotherhood', status: 'published' } }]
  const client = { from() { const chain = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, range: async () => ({ data: links, error: null }) }; return chain } }
  const wp = posts.map((entry, index) => ({ id: index + 1, link: entry.url, date_gmt: '2026-12-17T10:00:00', title: { rendered: entry.title }, content: { rendered: entry.text } }))
  const fetchImpl = async (target) => {
    const body = target.endsWith('/robots.txt') ? 'User-agent: *' : target.includes('/wp-json/') ? JSON.stringify(wp) : ''
    return { ok: Boolean(body), status: body ? 200 : 404, url: target, headers: { get: () => (target.includes('/wp-json/') ? 'application/json' : 'text/plain') }, text: async () => body }
  }
  const engine = {
    async resolveStructuredReferences() { return {} },
    async computeStructuredReview(_client, analysis) { return { preview: { items: analysis.records.map((_, index) => ({ index, status: 'ready', duplicates: [] })) } } },
  }
  const store = memoryWatchStore()
  const summary = await runSourceWatch({ client, store, engine, contract: 'hilo-cofrade/ingesta/v1', modelName: 'estructurado:hilo-cofrade/ingesta/v1', today: TODAY, now: new Date('2026-12-18T05:00:00Z'), dryRun: false, fetcher: createFetcher({ fetchImpl }) })
  assert.equal(summary.documents.length, 0)
  assert.equal(summary.items.doubtful, 1)
  assert.equal(summary.proposals.nueva, 1)
  assert.equal(store.state.documents.length, 0)
  assert.match(runSummaryLine(summary), /1 dudosas sin proponer/)
})
