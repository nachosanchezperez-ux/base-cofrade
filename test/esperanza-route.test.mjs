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
