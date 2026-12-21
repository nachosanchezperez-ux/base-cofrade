import assert from 'node:assert/strict'
import test from 'node:test'
import { canonicalUrl, extractProposals } from '../lib/source-watch/extract.js'
import { buildReviewDocument, classifyOutcome } from '../lib/source-watch/circuit.js'
import { parseFeed, parseWordPressPosts } from '../lib/source-watch/feeds.js'

const brotherhood = { type: 'brotherhood', name: 'Hermandad de Prueba' }
const opts = { today: '2026-12-17' }

// Estructura real de una convocatoria publicada el 17/12/2026 (HC-AUTOMATION-04):
// encabezados en mayúsculas, dos pasos y la fecha tras «Paso de …:».
const CALENDAR = [
  'Os informamos del calendario de igualás y ensayos.',
  'IGUALÁS Paso de Misterio: viernes 8 de enero de 2027, a las 21:00 h. Paso de Palio: viernes 15 de enero de 2027, a las 21:00 h.',
  'ENSAYOS Paso de Misterio: 1.º Ensayo: domingo 21 de febrero, a las 9:00 h. 2.º Ensayo: domingo 28 de febrero, a las 9:00 h. 3.º Ensayo: domingo 7 de marzo, a las 9:00 h.',
  'Paso de Palio: 1.º Ensayo: domingo 24 de enero, a las 9:30 h. 2.º Ensayo: domingo 31 de enero, a las 9:30 h. 3.º Ensayo y mudá: domingo 21 de febrero, en horario pendiente de confirmar.',
  'Todos los ensayos de ambos pasos se realizarán en la nave.',
].join(' ')

const calendarItem = { url: 'https://hermandad.example/2026/12/17/calendario/', guid: 'wp:7', title: 'CALENDARIO DE IGUALÁS Y ENSAYOS DE COSTALEROS PARA 2027', text: CALENDAR, published: '2026-12-17' }

test('A4 · un calendario con encabezados y dos pasos da una cita por fecha, con su paso y sin repetidas', () => {
  const rows = extractProposals(calendarItem, brotherhood, opts).map((p) => [p.record.subtipo, p.record.fecha, p.record.hora || '', p.record.paso])
  assert.deepEqual(rows, [
    ['iguala', '2027-01-08', '21:00', 'Paso de Misterio'],
    ['iguala', '2027-01-15', '21:00', 'Paso de Palio'],
    ['ensayo', '2027-02-21', '09:00', 'Paso de Misterio'],
    ['ensayo', '2027-02-28', '09:00', 'Paso de Misterio'],
    ['ensayo', '2027-03-07', '09:00', 'Paso de Misterio'],
    ['ensayo', '2027-01-24', '09:30', 'Paso de Palio'],
    ['ensayo', '2027-01-31', '09:30', 'Paso de Palio'],
    ['muda', '2027-02-21', '', 'Paso de Palio'],
  ])
})

test('A4 · una fecha ajena a la convocatoria no se toma como cita', () => {
  const item = { url: 'https://hermandad.example/iguala', guid: 'g', title: 'Igualá de costaleros', text: 'La igualá será el 9 de enero a las 21:00 h. Recordamos que la estación de penitencia será el 25 de marzo.', published: '2026-12-17' }
  assert.deepEqual(extractProposals(item, brotherhood, opts).map((p) => p.record.fecha), ['2027-01-09'])
})

test('A4 · la misma publicación por la API de WordPress o por RSS tiene los mismos identificadores', () => {
  const wp = parseWordPressPosts([{ id: 7, link: 'https://www.hermandad.example/2026/12/17/calendario/', date_gmt: '2026-12-17T10:00:00', title: { rendered: calendarItem.title }, content: { rendered: CALENDAR } }])[0]
  const rss = parseFeed(`<rss><channel><item><title>${calendarItem.title}</title><link>https://hermandad.example/2026/12/17/calendario</link><guid>https://hermandad.example/?p=7</guid><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate><description>${CALENDAR}</description></item></channel></rss>`)[0]
  assert.notEqual(wp.guid, rss.guid)
  const ids = (item) => extractProposals(item, brotherhood, opts).map((p) => p.id)
  assert.deepEqual(ids(wp), ids(rss))
  assert.equal(new Set(ids(wp)).size, 8)
  // Y por eso, en la ejecución siguiente, se reconoce como ya propuesta.
  const known = new Set(ids(wp))
  const [first] = extractProposals(rss, brotherhood, opts)
  assert.equal(classifyOutcome(first, { status: 'ready' }, known).outcome, 'duplicado')
})

test('A4 · dirección canónica: sin www, barra final, ancla ni parámetros de campaña', () => {
  assert.equal(canonicalUrl('https://WWW.Hermandad.example/a/b/?utm_source=x#top'), 'hermandad.example/a/b')
  assert.equal(canonicalUrl('https://hermandad.example/?p=7'), 'hermandad.example/?p=7')
  assert.equal(canonicalUrl('no es una url'), '')
})

test('A4 · una detección de confianza baja se revisa, pero no se incorpora por defecto', () => {
  const group = [
    { id: 'a', confidence: 'alta', reasons: [] },
    { id: 'b', confidence: 'baja', reasons: ['Tipo deducido solo del texto, no del título'] },
  ]
  const base = { registros: [{ tipo: 'iguala', fecha: '2027-01-08' }, { tipo: 'procesion', fecha: '2026-12-18' }] }
  const built = buildReviewDocument(base, group, [{ outcome: 'nueva' }, { outcome: 'nueva' }])
  assert.equal(built.document.registros.length, 2)
  assert.deepEqual(built.include, { 1: false })
})
