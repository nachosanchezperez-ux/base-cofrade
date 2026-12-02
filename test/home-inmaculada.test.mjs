import test from 'node:test'
import assert from 'node:assert/strict'
import { homeInmaculadaHighlight } from '../lib/inmaculada-route.js'

const items = [
  { id: 1, category: 'processions', categoryLabel: 'Procesión', title: 'Procesión de la Pura y Limpia del Postigo 2026', date: '2026-12-06', startTime: '17:00', municipality: 'Sevilla' },
  { id: 2, category: 'processions', categoryLabel: 'Procesión', title: 'Procesión de la Inmaculada · Umbrete · 2026', date: '2026-12-08', startTime: '19:00', municipality: 'Umbrete' },
  { id: 3, category: 'processions', categoryLabel: 'Procesión', title: 'Procesión de San Nicolás', date: '2026-12-06', municipality: 'Sevilla' },
  { id: 4, category: 'rosaries', categoryLabel: 'Rosario de la Aurora', title: 'Rosario de la Aurora · Arahal', date: '2026-12-08', startTime: '07:00', municipality: 'Arahal' },
  { id: 5, category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a la Pura y Limpia Concepción', date: '2026-12-08', municipality: 'Sevilla' },
  { id: 6, category: 'devotions', categoryLabel: 'Triduo', title: 'Triduo a la Inmaculada Concepción', date: '2026-12-05', endDate: '2026-12-08', startTime: '20:00', municipality: 'Sevilla' },
  { id: 7, category: 'devotions', categoryLabel: 'Misa', title: 'Eucaristía y Salve de la Inmaculada', date: '2026-12-08', municipality: 'Sevilla' },
  { id: 8, category: 'processions', categoryLabel: 'Procesión', title: 'Procesión de la Inmaculada', date: '2026-12-08', municipality: 'Lebrija', isCancelled: true },
  { id: 9, category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Nuestro Padre Jesús', date: '2026-12-05', municipality: 'Sevilla' },
]

test('destacado de la Inmaculada: solo salidas y besamanos, sin misas ni cultos', () => {
  const data = homeInmaculadaHighlight(items, '2026-12-02')
  assert.equal(data.daysToFeast, 6)
  assert.deepEqual(data.outings.map((entry) => entry.title), ['Procesión de la Pura y Limpia del Postigo', 'Rosario de la Aurora · Arahal', 'Procesión de la Inmaculada · Umbrete'])
  assert.deepEqual(data.kissing.map((entry) => entry.title), ['Besamanos a la Pura y Limpia Concepción'])
  assert.deepEqual(data.counts, { processions: 2, rosaries: 1, kissing: 2 })
  assert.equal('cults' in data.counts, false)
  assert.equal(JSON.stringify(data).includes('Triduo'), false)
  assert.equal(JSON.stringify(data).includes('Eucaristía'), false)
})

test('el destacado solo se ve del 25 de noviembre al 13 de diciembre', () => {
  assert.equal(homeInmaculadaHighlight(items, '2026-11-20'), null)
  assert.ok(homeInmaculadaHighlight(items, '2026-11-25'))
  assert.equal(homeInmaculadaHighlight(items, '2026-12-08').isFeastToday, true)
  assert.equal(homeInmaculadaHighlight(items, '2026-12-14'), null)
})
