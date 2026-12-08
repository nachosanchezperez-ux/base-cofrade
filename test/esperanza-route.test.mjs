import test from 'node:test'
import assert from 'node:assert/strict'
import { buildEsperanzaRoute, esperanzaWindow, esperanzaRouteEventItems } from '../lib/esperanza-route.js'

const item = (title, id, endDate = '2026-12-18') => ({ id, title, category: 'devotions', categoryLabel: 'Besamanos', date: '2026-12-18', endDate, municipality: 'Sevilla', place: 'Templo', organizer: 'Hermandad' })
test('includes the Sol, La O and Esperanzas, excludes unrelated cults', () => {
  const items = [item('Besamanos a Nuestra Señora del Sol', 'sol'), item('Besamanos a María Santísima de la O Coronada', 'o'), item('Besamanos a la Esperanza Macarena', 'macarena', '2026-12-20'), item('Besamanos a María Santísima de la Salud', 'salud'), {...item('Besamanos a la Esperanza', 'cancelled'), isCancelled: true}]
  assert.equal(esperanzaRouteEventItems(items, '2026-12-08').length, 3)
  const route = buildEsperanzaRoute(items, '2026-12-08')
  assert.equal(route.feastCount, 3)
  assert.equal(route.total, 5)
  assert.equal(route.days.length, 3)
})
test('seasonal highlight starts early and annual URL rolls over', () => {
  assert.equal(esperanzaWindow('2026-12-08').homeVisible, true)
  assert.equal(esperanzaWindow('2026-12-22').year, 2027)
  assert.equal(esperanzaWindow('2026-12-22').homeVisible, false)
})

test('hero summary counts besamanos, temples and picks unique photos from the fichas first', async () => {
  const { esperanzaHeroSummary } = await import('../lib/esperanza-route.js')
  const photoItem = (title, id, extra = {}) => ({ ...item(title, id), imageKind: 'photo', ...extra })
  const items = [
    photoItem('Besamanos a la Esperanza Macarena', 'macarena', { endDate: '2026-12-20', place: 'Basílica', organizer: 'Macarena', imagePath: '/act.jpg', photo: { source: 'event', credit: '' } }),
    photoItem('Besamanos a María Santísima de la O Coronada', 'o', { place: 'Parroquia de la O', organizer: 'La O', imagePath: '/o.jpg', photo: { source: 'titular', credit: 'Fotografía · Autor', name: 'María Santísima de la O' } }),
    photoItem('Besamanos a Nuestra Señora del Sol', 'sol', { place: 'Capilla del Sol', organizer: 'El Sol', imagePath: '/o.jpg', photo: { source: 'titular', credit: 'Fotografía · Autor' } }),
    item('Besamanos a la Esperanza de Triana', 'triana'),
  ]
  const summary = esperanzaHeroSummary(buildEsperanzaRoute(items, '2026-12-08'))
  assert.equal(summary.year, 2026)
  assert.equal(summary.besamanos, 4)
  assert.equal(summary.temples, 4)
  assert.equal(summary.municipalities, 1)
  assert.equal(summary.feastCount, 4)
  // La foto de la ficha va primero; la repetida (/o.jpg) no se duplica.
  assert.deepEqual(summary.photos.map((photo) => photo.src), ['/o.jpg', '/act.jpg'])
  // El 18 va antes «El Sol» que «La O» (orden alfabético a igual hora).
  assert.equal(summary.photos[0].caption, 'Nuestra Señora del Sol')
  assert.deepEqual(summary.credits, ['Fotografía · Autor'])
  assert.equal(esperanzaHeroSummary(null), null)
})

test('SEO copy keeps the year in the title and fits the description', async () => {
  const { esperanzaSeoCopy } = await import('../lib/esperanza-route.js')
  const copy = esperanzaSeoCopy(2026)
  assert.equal(copy.title, 'Besamanos de la Esperanza 2026 en Sevilla')
  assert.ok(copy.title.length + ' · Hilo Cofrade'.length <= 60)
  assert.ok(copy.description.length <= 160, copy.description.length)
  assert.match(copy.description, /Sevilla y provincia/)
  assert.equal(esperanzaSeoCopy('').title, 'Besamanos de la Esperanza en Sevilla')
})
