import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildAgendaTemporalLanding, TEMPORAL_AGENDA_PAGES } from '../lib/agenda-temporal-landing.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const item = (overrides) => ({
  isUpcoming: true,
  isCancelled: false,
  municipality: 'Sevilla',
  scope: 'capital',
  startTime: '',
  endTime: '',
  endDate: '',
  ...overrides,
})

const items = [
  item({ id: 'aurora', key: 'rosaries:aurora', category: 'rosaries', title: 'Rosario de la Aurora de los Dolores', date: '2026-12-08', startTime: '07:00', municipality: 'Arahal', scope: 'province' }),
  item({ id: 'trinidad', key: 'rosaries:trinidad', category: 'rosaries', title: 'Rosario vespertino de la Esperanza', date: '2026-12-12', startTime: '18:00', endTime: '20:45' }),
  item({ id: 'sanbenito', key: 'transfers:sanbenito', category: 'transfers', title: 'Traslado de la Encarnación', date: '2026-12-12', startTime: '17:00' }),
  item({ id: 'nieves', key: 'devotions:nieves', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Nuestra Señora de las Nieves', date: '2026-11-28', endDate: '2026-12-08' }),
  item({ id: 'sentencia', key: 'devotions:sentencia', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Jesús de la Sentencia', date: '2026-12-04' }),
  item({ id: 'triduo', key: 'devotions:triduo', category: 'devotions', categoryLabel: 'Triduo', title: 'Triduo a la Virgen de la Cabeza', date: '2026-12-01', startTime: '20:00' }),
  item({ id: 'postigo', key: 'processions:postigo', category: 'processions', title: 'Procesión del Postigo', date: '2026-12-06', startTime: '17:00' }),
  item({ id: 'pasado', key: 'rosaries:pasado', category: 'rosaries', title: 'Rosario ya celebrado', date: '2026-11-01', isUpcoming: false }),
]
const now = new Date('2026-11-29T22:00:00Z')

test('/agenda-cofrade/rosarios reúne los próximos rosarios y traslados, en orden de calendario', () => {
  const landing = buildAgendaTemporalLanding({ period: 'rosaries', items, today: '2026-11-29', now })
  assert.equal(landing.path, '/agenda-cofrade/rosarios')
  assert.deepEqual(landing.items.map((entry) => entry.id), ['aurora', 'sanbenito', 'trinidad'])
  assert.equal(landing.count, 3)
  assert.match(landing.summary, /^Hay 3 actos anunciados en Sevilla y su provincia, el próximo el martes 8 de diciembre de 2026\.$/)
  assert.match(landing.summaryWithPlaces, /Arahal/)
  assert.equal(landing.temporalCoverage, '2026-12-08/2026-12-12')
  assert.equal(landing.queryPeriod, '')
  assert.deepEqual(landing.related, [])
})

test('/agenda-cofrade/besamanos deja fuera triduos y salidas; el besamanos ya empezado va hoy', () => {
  const landing = buildAgendaTemporalLanding({ period: 'besamanos', items, today: '2026-11-29', now })
  assert.deepEqual(landing.items.map((entry) => entry.id), ['nieves', 'sentencia'])
  assert.equal(landing.items[0].temporalDate, '2026-11-29')
  assert.match(landing.summary, /^Hay 2 besamanos y besapiés anunciados/)
})

test('en temporada, la página de besamanos enlaza la Ruta de la Inmaculada; fuera de ella, no', () => {
  const inSeason = buildAgendaTemporalLanding({ period: 'besamanos', items, today: '2026-11-29', now })
  assert.equal(inSeason.related[0].href, '/agenda-cofrade/besamanos-inmaculada')
  const outOfSeason = buildAgendaTemporalLanding({ period: 'besamanos', items, today: '2026-10-10', now: new Date('2026-10-10T10:00:00Z') })
  assert.deepEqual(outOfSeason.related, [])
})

test('sin actos de ese tipo, la página dice que no hay ninguno anunciado', () => {
  const landing = buildAgendaTemporalLanding({ period: 'rosaries', items: [], today: '2026-11-29', now })
  assert.equal(landing.count, 0)
  assert.equal(landing.summary, '')
  assert.equal(landing.emptyHeading, 'No hay rosarios ni traslados anunciados ahora mismo')
})

test('las dos páginas son rutas propias, canónicas y están en el sitemap', () => {
  for (const [slug, period] of [['rosarios', 'rosaries'], ['besamanos', 'besamanos']]) {
    const page = read(`app/agenda-cofrade/${slug}/page.js`)
    assert.match(page, /getAgendaCofrade/)
    assert.match(page, new RegExp(`period: '${period}'`))
    assert.match(page, /socialMetadata/)
    assert.equal(TEMPORAL_AGENDA_PAGES[period].slug, slug)
  }
  const sitemap = read('app/sitemap.js')
  assert.match(sitemap, /'\/agenda-cofrade\/rosarios'/)
  assert.match(sitemap, /'\/agenda-cofrade\/besamanos'/)
})

test('la miga de las fichas de rosario lleva a su página, no al filtro sin indexar', () => {
  const detail = read('app/agenda-cofrade/rosarios/[slug]/page.js')
  assert.doesNotMatch(detail, /categoria=rosaries/)
  assert.doesNotMatch(detail, /agenda-cofrade#rosarios/)
  assert.match(detail, /href: '\/agenda-cofrade\/rosarios'/)
  assert.match(detail, /path: '\/agenda-cofrade\/rosarios'/)
})
