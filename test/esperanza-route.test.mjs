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

test('the anchor-and-mariquilla emblem file matches its generator and is reused everywhere', async () => {
  const { readFileSync } = await import('node:fs')
  const { esperanzaEmblemSvg, ESPERANZA_EMBLEM_PATH } = await import('../lib/esperanza-emblem.js')
  const svg = esperanzaEmblemSvg()
  assert.equal(readFileSync(new URL(`../public${ESPERANZA_EMBLEM_PATH}`, import.meta.url), 'utf8'), `${svg}\n`, 'regenera con node scripts/esperanza-emblem.mjs')
  assert.match(svg, /^<svg [^>]*viewBox="0 0 240 330"/)
  assert.doesNotMatch(svg, /<script|href=|<image/)
  // Todos los degradados llevan prefijo propio para no chocar con otros SVG.
  for (const [, id] of svg.matchAll(/id="([^"]+)"/g)) assert.match(id, /^esp-/)
  assert.ok(svg.length < 40_000)
  for (const file of ['../app/agenda-cofrade/besamanos-esperanza/page.js', '../components/HomeInmaculada.js']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.match(source, /ESPERANZA_EMBLEM_PATH/)
    // Visible también en móvil: sin carga diferida, que dejaba el hueco vacío.
    assert.doesNotMatch(source, /loading="lazy"/)
    assert.match(source, /jewelInline/)
  }
  assert.match(readFileSync(new URL('../lib/esperanza-social-image.js', import.meta.url), 'utf8'), /esperanzaEmblemSvg\(\)/)
})

test('la Candelá de la O lleva el escudo de su Hermandad, sin hueco si falta, y acciones reutilizadas', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
  assert.match(read('../app/agenda-cofrade/besamanos-esperanza/page.js'), /<CandelaCard key=\{item\.id\} item=\{item\} \/>/)
  const card = read('../app/agenda-cofrade/besamanos-esperanza/CandelaCard.js')
  assert.match(card, /item\.relatedBrotherhoodCrestPath/)
  assert.match(card, /\{crest \? \(/)
  assert.match(card, /alt=\{`Escudo de /)
  assert.match(card, /<ShareActions /)
  assert.match(card, /agendaDirectionsHref\(/)
  assert.match(card, /Hora por confirmar/)
  // El escudo llega desde la Hermandad del concierto, sin consultas nuevas.
  assert.match(read('../lib/supabase/concert-events.js'), /brotherhoodCrestPath: brotherhood\?\.crest_path \|\| ''/)
  assert.match(read('../lib/supabase/agenda-cofrade.js'), /relatedBrotherhoodCrestPath: item\.brotherhoodCrestPath \|\| ''/)
})

test('los demás besamanos de esos días van aparte, se pueden añadir a la ruta y no cuentan en las cifras', async () => {
  const { esperanzaCompanionItems, esperanzaHeroSummary } = await import('../lib/esperanza-route.js')
  const items = [
    item('Besamanos a la Esperanza Macarena', 'macarena', '2026-12-20'),
    { ...item('Besamanos a María Santísima de Guadalupe', 'guadalupe', '2026-12-20'), place: 'Capilla del Rosario' },
    { ...item('Devoto Besamanos a María Santísima de la Salud', 'salud', '2026-12-19'), date: '2026-12-19' },
    { ...item('Besamanos a Nuestra Señora de Loreto', 'loreto'), isCancelled: true },
    { ...item('Besamanos a la Virgen del Rosario', 'fuera'), date: '2026-12-23', endDate: '2026-12-23' },
    { ...item('Función a Nuestra Señora de la Esperanza', 'funcion'), categoryLabel: 'Función' },
  ]
  assert.deepEqual(esperanzaCompanionItems(items, '2026-12-15').map((entry) => entry.id), ['guadalupe', 'salud'])
  const route = buildEsperanzaRoute(items, '2026-12-15')
  assert.equal(route.total, 3)
  assert.equal(route.feastCount, 1)
  assert.equal(route.othersTotal, 4)
  const friday = route.days.find((day) => day.date === '2026-12-18')
  assert.deepEqual(friday.towns.flatMap((town) => town.stops.map((stop) => stop.id)), ['macarena:2026-12-18'])
  assert.deepEqual(friday.others.flatMap((town) => town.stops.map((stop) => stop.id)), ['guadalupe:2026-12-18'])
  assert.equal(friday.others[0].stops[0].mapsUrl.includes('Capilla%20del%20Rosario'), true)
  assert.equal(route.days.find((day) => day.date === '2026-12-19').othersCount, 2)
  assert.equal(esperanzaHeroSummary(route).besamanos, 1)
  assert.equal(esperanzaHeroSummary(route).feastCount, 1)
})

test('la ruta pinta el bloque de otros besamanos y los mete en «Mi ruta»', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../components/InmaculadaRoute.js', import.meta.url), 'utf8')
  assert.match(source, /\[\.\.\.day\.towns, \.\.\.\(day\.others \|\| \[\]\)\]/)
  assert.match(source, /<TownList towns=\{day\.others\}/)
  assert.match(readFileSync(new URL('../app/agenda-cofrade/besamanos-esperanza/page.js', import.meta.url), 'utf8'), /othersLabel="Otros besamanos ese día"/)
})
