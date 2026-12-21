import test from 'node:test'
import assert from 'node:assert/strict'
import { buildInmaculadaRoute, homeInmaculadaHighlight, homeInmaculadaRoute, inmaculadaWindow, mapsRouteUrl, mapsSearchUrl, MAPS_ROUTE_MAX_STOPS, routeTravelMode } from '../lib/inmaculada-route.js'

const item = (id, date, extra = {}) => ({
  id, category: 'devotions', categoryLabel: 'Besamanos', title: `Besamanos ${id}`, organizer: `Hdad. ${id}`, organizerHref: `/hermandades/${id}`,
  date, endDate: '', place: `Templo ${id}`, municipality: 'Sevilla', daySchedules: [], timeText: '', ...extra,
})

test('ventana del 4 al 13 de diciembre; pasado el 13, la del año siguiente', () => {
  assert.deepEqual(inmaculadaWindow('2026-11-29'), { year: 2026, start: '2026-12-04', end: '2026-12-13', feast: '2026-12-08', homeVisible: true })
  assert.equal(inmaculadaWindow('2026-12-14').year, 2027)
  assert.equal(inmaculadaWindow('2026-11-20').homeVisible, false)
  assert.equal(inmaculadaWindow(''), null)
})

test('cada día del besamanos es una parada, con el horario de ese día', () => {
  const route = buildInmaculadaRoute([
    item('negritos', '2026-12-06', { endDate: '2026-12-08', daySchedules: [
      { celebrationDate: '2026-12-06', timeText: '10:00–14:00 y 17:00–21:00' },
      { celebrationDate: '2026-12-08', timeText: '10:00–21:00' },
    ] }),
    item('estepa', '2026-12-05', { municipality: 'Estepa', categoryLabel: 'Besamanos extraordinario', endDate: '2026-12-06' }),
    item('fuera', '2026-11-28'),
    { ...item('rosario', '2026-12-08'), category: 'rosaries', categoryLabel: 'Rosario' },
    item('cancelado', '2026-12-08', { isCancelled: true }),
  ], '2026-11-29')
  assert.deepEqual(route.days.map((day) => day.date), ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'])
  assert.equal(route.total, 5)
  assert.equal(route.feastCount, 1)
  const feast = route.days.find((day) => day.isFeast)
  assert.equal(feast.towns[0].stops[0].timeText, '10:00–21:00')
  const sixth = route.days.find((day) => day.date === '2026-12-06')
  assert.deepEqual(sixth.towns.map((town) => town.municipality), ['Sevilla', 'Estepa'])
  assert.equal(sixth.towns[1].stops[0].isExtraordinary, true)
})

test('enlaces de Google Maps: lugar y ruta a pie con un máximo de paradas', () => {
  assert.equal(mapsSearchUrl({ place: 'San Martín', municipality: 'Sevilla' }), 'https://www.google.com/maps/search/?api=1&query=San%20Mart%C3%ADn%2C%20Sevilla')
  const stops = Array.from({ length: 12 }, (_, index) => ({ place: `T${index}`, municipality: 'Sevilla' }))
  const url = new URL(mapsRouteUrl(stops))
  assert.equal(url.searchParams.get('travelmode'), 'walking')
  assert.equal(url.searchParams.get('destination'), `T${MAPS_ROUTE_MAX_STOPS - 1}, Sevilla`)
  assert.equal(url.searchParams.get('waypoints').split('|').length, MAPS_ROUTE_MAX_STOPS - 1)
  assert.equal(mapsRouteUrl([]), '')
})

test('la ruta pasa a ir en coche cuando junta varias localidades', () => {
  const sevilla = [{ place: 'Capilla de los Marineros', municipality: 'Sevilla' }, { place: 'Basílica de la Macarena', municipality: '' }]
  assert.equal(routeTravelMode(sevilla), 'walking')
  const mixed = [...sevilla, { place: 'Hermanas de la Cruz', municipality: 'Estepa' }]
  assert.equal(routeTravelMode(mixed), 'driving')
  assert.equal(new URL(mapsRouteUrl(mixed)).searchParams.get('travelmode'), 'driving')
  assert.equal(routeTravelMode([{ place: 'Vera-Cruz', municipality: 'Marchena' }, { place: 'San Juan', municipality: 'marchena' }]), 'walking')
  const beyond = [...Array.from({ length: MAPS_ROUTE_MAX_STOPS }, (_, i) => ({ place: `T${i}`, municipality: 'Sevilla' })), { place: 'Lejos', municipality: 'Écija' }]
  assert.equal(routeTravelMode(beyond), 'walking')
  assert.equal(routeTravelMode([]), 'walking')
})

test('el acceso de la portada solo aparece en temporada y con besamanos', () => {
  const items = [item('a', '2026-12-08')]
  assert.equal(homeInmaculadaRoute(items, '2026-11-29').total, 1)
  assert.equal(homeInmaculadaRoute(items, '2026-12-08').isFeastToday, true)
  assert.equal(homeInmaculadaRoute(items, '2026-11-10'), null)
  assert.equal(homeInmaculadaRoute([], '2026-11-29'), null)
})

test('las procesiones de esos días se destacan en su jornada', () => {
  const route = buildInmaculadaRoute([
    item('a', '2026-12-08'),
    { id: 'p', category: 'processions', categoryLabel: 'Procesión de Gloria', title: 'Procesión de la Pura y Limpia', date: '2026-12-06', startTime: '17:00', endTime: '20:30', organizer: 'Pura y Limpia', href: '/x' },
    { id: 'q', category: 'processions', title: 'Fuera de fechas', date: '2026-12-20' },
  ], '2026-11-29')
  const sixth = route.days.find((day) => day.date === '2026-12-06')
  assert.equal(sixth.processions[0].title, 'Procesión de la Pura y Limpia')
  assert.equal(sixth.processions[0].timeText, '17:00 – 20:30')
  assert.equal(sixth.count, 0)
  assert.equal(route.days.length, 2)
})

test('las tarjetas no repiten «Besamanos»: muestran la imagen', async () => {
  const { kissingStopTitle, routeProcessionTitle } = await import('../lib/inmaculada-route.js')
  assert.equal(kissingStopTitle('Besamanos a Nuestra Señora de Guía'), 'Nuestra Señora de Guía')
  assert.equal(kissingStopTitle('Besamanos a la Pura y Limpia Concepción'), 'La Pura y Limpia Concepción')
  assert.equal(kissingStopTitle('Solemne Besamanos a Madre de Dios de la Palma'), 'Madre de Dios de la Palma')
  assert.equal(kissingStopTitle('Devoto Besamanos de María Santísima de la Concepción'), 'María Santísima de la Concepción')
  assert.equal(kissingStopTitle('Besamanos de Santa Lucía'), 'Santa Lucía')
  assert.equal(kissingStopTitle('Besamanos Magno de Estepa · la Inmaculada Concepción'), 'La Inmaculada Concepción')
  assert.equal(kissingStopTitle('Besamanos Magno de Estepa · Nuestra Señora del Valle'), 'Nuestra Señora del Valle')
  assert.equal(kissingStopTitle('Besamanos extraordinario del 425 aniversario'), 'Besamanos extraordinario del 425 aniversario')
  assert.equal(kissingStopTitle('Besamanos'), 'Besamanos')
  assert.equal(routeProcessionTitle('Procesión de la Inmaculada · Lebrija · 2026'), 'Procesión de la Inmaculada · Lebrija')
  assert.equal(routeProcessionTitle('Procesión de la Pura y Limpia del Postigo 2026'), 'Procesión de la Pura y Limpia del Postigo')
})

test('la portada no mantiene la Inmaculada tras la fiesta con besamanos ajenos', () => {
  const unrelated = item('otro', '2026-12-13')
  const expired = item('inmaculada', '2026-12-08')
  assert.equal(homeInmaculadaHighlight([unrelated, expired], '2026-12-11'), null)
  assert.equal(buildInmaculadaRoute([unrelated, expired], '2026-12-11').total, 2)
  const pending = item('pura-y-limpia', '2026-12-12', { title: 'Besamanos de la Pura y Limpia' })
  const highlight = homeInmaculadaHighlight([unrelated, expired, pending], '2026-12-11')
  assert.equal(highlight.counts.kissing, 1)
  assert.equal(highlight.kissing[0].date, '2026-12-12')
})
