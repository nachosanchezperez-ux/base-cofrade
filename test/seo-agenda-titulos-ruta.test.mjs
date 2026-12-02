import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TEMPORAL_AGENDA_PAGES } from '../lib/agenda-temporal-landing.js'
import { inmaculadaRouteEventItems } from '../lib/inmaculada-route.js'
import { agendaEventListJsonLd } from '../lib/agenda-event-jsonld.js'

const BRAND = ' · Hilo Cofrade'

test('títulos de Adviento, Rosarios y la Ruta caben en el resultado de búsqueda (≤ 62 con la marca)', () => {
  for (const title of [TEMPORAL_AGENDA_PAGES.advent.title, TEMPORAL_AGENDA_PAGES.rosaries.title]) {
    assert.ok(`${title}${BRAND}`.length <= 62, title)
  }
  const page = readFileSync(new URL('../app/agenda-cofrade/besamanos-inmaculada/page.js', import.meta.url), 'utf8')
  const title = page.match(/const TITLE = '([^']+)'/)[1]
  assert.ok(`${title}${BRAND}`.length <= 62, title)
  assert.match(page, /agendaEventListJsonLd\(inmaculadaRouteEventItems\(/)
})

test('la Ruta de la Inmaculada publica sus actos como lista de Event', () => {
  const items = [
    { id: 'a', key: 'a', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a la Inmaculada', date: '2026-12-07', endDate: '2026-12-08', startTime: '10:00', municipality: 'Sevilla', place: 'Parroquia', organizer: 'Hermandad A', organizerHref: '/hermandades/a' },
    { id: 'b', key: 'b', category: 'processions', categoryLabel: 'Procesión', title: 'Procesión de la Pura y Limpia', date: '2026-12-06', startTime: '17:00', municipality: 'Sevilla' },
    { id: 'c', key: 'c', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos de enero', date: '2027-01-10', municipality: 'Sevilla' },
    { id: 'd', key: 'd', category: 'cults', categoryLabel: 'Triduo', title: 'Triduo', date: '2026-12-08', municipality: 'Sevilla' },
    { id: 'e', key: 'e', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos suspendido', date: '2026-12-08', isCancelled: true },
  ]
  const route = inmaculadaRouteEventItems(items, '2026-12-02')
  assert.deepEqual(route.map((item) => item.id), ['a', 'b'])
  const list = agendaEventListJsonLd(route, { name: 'Ruta', url: 'https://hilocofrade.es/agenda-cofrade/besamanos-inmaculada' })
  assert.equal(list['@type'], 'ItemList')
  assert.equal(list.numberOfItems, 2)
  assert.equal(list.itemListElement[0].item['@type'], 'Event')
  assert.equal(list.itemListElement[0].item.startDate, '2026-12-07T10:00:00+01:00')
})
