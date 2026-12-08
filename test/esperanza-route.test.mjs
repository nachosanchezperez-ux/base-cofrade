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

test('hero summary counts each besamanos once, its temples and the 18th', async () => {
  const { esperanzaHeroSummary } = await import('../lib/esperanza-route.js')
  const items = [
    { ...item('Besamanos a la Esperanza Macarena', 'macarena', '2026-12-20'), place: 'Basílica' },
    { ...item('Besamanos a María Santísima de la O Coronada', 'o'), place: 'Parroquia de la O' },
    { ...item('Besamanos a Nuestra Señora del Sol', 'sol'), place: 'Capilla del Sol', municipality: 'Sevilla' },
    { ...item('Besamanos a la Esperanza', 'pueblo'), place: 'Parroquia', municipality: 'Lebrija' },
  ]
  const summary = esperanzaHeroSummary(buildEsperanzaRoute(items, '2026-12-08'))
  assert.deepEqual(summary, { year: 2026, besamanos: 4, temples: 4, municipalities: 2, feastCount: 4 })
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

test('the Esperanza anchor is one self-contained SVG reused by header, home card and share image', async () => {
  const { esperanzaAnchorSvg, esperanzaAnchorDataUri } = await import('../lib/esperanza-anchor.js')
  const svg = esperanzaAnchorSvg({ color: '#123456' })
  assert.match(svg, /^<svg [^>]*viewBox="0 0 120 160"/)
  assert.match(svg, /<\/svg>$/)
  assert.match(svg, /#123456/)
  assert.doesNotMatch(svg, /<script|href=/)
  assert.match(esperanzaAnchorDataUri(), /^data:image\/svg\+xml;base64,/)
  const { readFileSync } = await import('node:fs')
  for (const file of ['../app/agenda-cofrade/besamanos-esperanza/page.js', '../components/HomeInmaculada.js', '../lib/esperanza-social-image.js']) {
    assert.match(readFileSync(new URL(file, import.meta.url), 'utf8'), /esperanzaAnchor(Svg|DataUri)/)
  }
})
