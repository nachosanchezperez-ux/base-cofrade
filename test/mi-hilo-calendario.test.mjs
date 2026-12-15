import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { calendarSubscribeLinks, miHiloCalendarFollows, miHiloCalendarPath } from '../lib/agenda-ics-links.js'
import { miHiloCalendarItems } from '../lib/agenda-ics.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('solo hermandades: se conserva la ruta «Mis hermandades» (suscripciones existentes)', () => {
  assert.equal(
    miHiloCalendarPath({ brotherhoods: [{ slug: 'hermandad-de-la-macarena' }], bands: [], municipalities: [] }),
    '/calendario/mis-hermandades/hermandad-de-la-macarena.ics',
  )
  assert.equal(miHiloCalendarPath({}), '')
})

test('con bandas o localidades: una ruta de Mi Hilo ordenada y estable', () => {
  const path = miHiloCalendarPath({
    brotherhoods: [{ slug: 'b-her' }, { slug: 'a-her' }],
    bands: [{ slug: 'banda-x' }],
    municipalities: [{ slug: 'lebrija' }, { slug: 'lebrija' }, { slug: 'MAL slug' }],
  })
  assert.equal(path, '/calendario/mi-hilo/h.a-her~b-her_b.banda-x_l.lebrija.ics')
  assert.equal(miHiloCalendarPath({ municipalities: ['sevilla-capital'] }), '/calendario/mi-hilo/l.sevilla-capital.ics')
  const links = calendarSubscribeLinks(path)
  assert.equal(links.webcal, 'webcal://hilocofrade.es/calendario/mi-hilo/h.a-her~b-her_b.banda-x_l.lebrija.ics')
  assert.equal(calendarSubscribeLinks('/calendario/mi-hilo/../x.ics'), null)
  assert.equal(calendarSubscribeLinks('/calendario/mi-hilo/z.x.ics'), null)
})

test('la ruta se lee de vuelta, sin basura y con un máximo de 40 en total', () => {
  assert.deepEqual(miHiloCalendarFollows('h.a~b_b.banda-x_l.lebrija.ics'), { brotherhoods: ['a', 'b'], bands: ['banda-x'], municipalities: ['lebrija'] })
  assert.deepEqual(miHiloCalendarFollows('x.y_l.../..'), { brotherhoods: [], bands: [], municipalities: [] })
  const many = Array.from({ length: 50 }, (_, index) => `s${index}`)
  const path = miHiloCalendarPath({ brotherhoods: many, bands: ['banda-x'] })
  const parsed = miHiloCalendarFollows(path.split('/').pop())
  assert.equal(parsed.brotherhoods.length + parsed.bands.length + parsed.municipalities.length, 40)
})

test('reúne actos de hermandades, bandas y localidades seguidas, una vez cada uno', () => {
  const future = '2099-03-01'
  const items = [
    { key: 'a1', id: 1, category: 'devotions', title: 'Culto prueba', date: future, isUpcoming: true, organizerHref: '/hermandades/a-her', municipality: 'Sevilla' },
    { key: 'a2', id: 2, category: 'concerts', title: 'Concierto prueba', date: future, isUpcoming: true, organizerHref: '/bandas/banda-x', municipality: 'Utrera' },
    { key: 'a3', id: 3, category: 'processions', title: 'Salida prueba', date: future, isUpcoming: true, organizerHref: '/hermandades/otra', municipality: 'Lebrija' },
    { key: 'a4', id: 4, category: 'processions', title: 'No seguida', date: future, isUpcoming: true, organizerHref: '/hermandades/otra', municipality: 'Écija' },
    { key: 'a1', id: 1, category: 'devotions', title: 'Culto prueba (repetido)', date: future, isUpcoming: true, organizerHref: '/hermandades/a-her', bands: [{ href: '/bandas/banda-x' }], municipality: 'Sevilla' },
  ]
  const result = miHiloCalendarItems(items, { brotherhoods: ['a-her'], bands: ['banda-x'], municipalities: ['lebrija'] })
  assert.deepEqual(result.map((item) => item.key), ['a1', 'a2', 'a3'])
})

test('Mi Hilo ofrece la suscripción también a quien sigue solo bandas o localidades', () => {
  const source = read('components/MiHilo.js')
  assert.match(source, /path=\{miHiloCalendarPath\(follows\)\}/)
  assert.match(source, /\{followCount \? \(\s*<CalendarSubscribeLinks/)
  const route = read('app/calendario/mi-hilo/[seleccion]/route.js')
  assert.match(route, /miHiloCalendarItems\(items, follows\)/)
  assert.match(route, /status: 404/)
})
