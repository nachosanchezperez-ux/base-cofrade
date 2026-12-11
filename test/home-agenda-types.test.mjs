import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildHomeAgendaTypes, itemColor, readableOn } from '../lib/home-agenda-types.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const item = (o) => ({ isUpcoming: true, isCancelled: false, municipality: 'Sevilla', endDate: '', startTime: '', endTime: '', music: [], ...o })
const colorsById = new Map([['postigo', ['#66B8D4', '#FFFFFF']], ['nieves', ['#FFFFFF', '#B08D3C', '#234A78']], ['trinidad', ['#FFFFFF', '#111111']]])

const items = [
  item({ id: 'postigo', key: 'processions:postigo', category: 'processions', title: 'Procesión de la Pura y Limpia del Postigo 2026', organizer: 'Pura y Limpia del Postigo', brotherhoodId: 'postigo', date: '2026-12-06', startTime: '17:00', endTime: '20:30', music: [{ name: 'Maestro Tejera', href: '/bandas/maestro-tejera' }] }),
  item({ id: 'arahal', key: 'rosaries:arahal', category: 'rosaries', title: 'Rosario de la Aurora · Arahal · 2026', municipality: 'Arahal', date: '2026-12-08', startTime: '07:00' }),
  item({ id: 'estepa', key: 'processions:estepa', category: 'processions', title: 'Procesión de la Inmaculada · Estepa · 2026', municipality: 'Estepa', date: '2026-12-08', startTime: '09:30', endTime: '12:00' }),
  item({ id: 'lebrija', key: 'processions:lebrija', category: 'processions', title: 'Procesión de la Inmaculada · Lebrija · 2026', municipality: 'Lebrija', date: '2026-12-08', startTime: '10:00' }),
  item({ id: 'umbrete', key: 'processions:umbrete', category: 'processions', title: 'Procesión de la Inmaculada · Umbrete · 2026', municipality: 'Umbrete', date: '2026-12-08' }),
  item({ id: 'trinidad', key: 'rosaries:trinidad', category: 'rosaries', title: 'Rosario vespertino de la Esperanza', brotherhoodId: 'trinidad', date: '2026-12-12', startTime: '18:00', endTime: '20:45' }),
  item({ id: 'nieves', key: 'devotions:nieves', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Nuestra Señora de las Nieves', brotherhoodId: 'nieves', date: '2026-12-05', endDate: '2026-12-08' }),
  item({ id: 'magno1', key: 'devotions:m1', category: 'devotions', categoryLabel: 'Besamanos extraordinario', title: 'Besamanos Magno de Estepa · Nuestra Señora de la Asunción', date: '2026-12-05', endDate: '2026-12-06', extraordinaryKind: 'anniversary' }),
  item({ id: 'magno2', key: 'devotions:m2', category: 'devotions', categoryLabel: 'Besamanos extraordinario', title: 'Besamanos Magno de Estepa · Nuestra Señora del Valle', date: '2026-12-05', endDate: '2026-12-06', extraordinaryKind: 'anniversary' }),
  item({ id: 'sentencia', key: 'devotions:sentencia', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Nuestro Padre Jesús de la Sentencia', date: '2026-12-04' }),
  item({ id: 'triduo', key: 'devotions:triduo', category: 'devotions', categoryLabel: 'Triduo', title: 'Triduo', date: '2026-12-01' }),
]
const now = new Date('2026-11-29T23:00:00Z')

test('una salida en su día va en tarjeta grande con su color, horas y banda', () => {
  const types = buildHomeAgendaTypes({ items, today: '2026-11-30', now, colorsById })
  const [first] = types.outings
  assert.equal(first.mode, 'card')
  assert.equal(first.label, 'DOM 6 DIC')
  const card = first.cards[0]
  assert.equal(card.color.bg, '#66B8D4')
  assert.equal(card.color.fg, '#112339')
  assert.equal(card.start, '17:00')
  assert.equal(card.end, '20:30')
  assert.equal(card.bands[0].name, 'Maestro Tejera')
  assert.equal(card.title, 'Procesión de la Pura y Limpia del Postigo 2026')
})

test('varias salidas el mismo día van en parrilla horaria, sin inventar horas', () => {
  const types = buildHomeAgendaTypes({ items, today: '2026-11-30', now, colorsById })
  const day = types.outings[1]
  assert.equal(day.mode, 'grid')
  assert.equal(day.total, 3)
  assert.deepEqual(day.hours, ['9', '10', '11', '12'])
  const byTown = Object.fromEntries(day.cards.map((card) => [card.municipality, card]))
  assert.equal(byTown.Estepa.bar.open, false)
  assert.equal(byTown.Lebrija.bar.open, true)
  assert.equal(byTown.Umbrete.bar, null)
  assert.equal(day.nowLine, null)
  assert.equal(byTown.Estepa.title, 'Procesión de la Inmaculada')
})

test('el día de hoy la parrilla marca la hora actual y cuenta las que están en la calle', () => {
  const at1030 = new Date('2026-12-08T09:30:00Z')
  const types = buildHomeAgendaTypes({ items, today: '2026-12-08', now: at1030, colorsById })
  const day = types.outings[0]
  assert.equal(day.mode, 'grid')
  assert.ok(day.nowLine > 0 && day.nowLine < 100)
  assert.ok(day.liveCount >= 1)
})

test('besamanos: ventana de 5 días, un acto conjunto cuenta una fila y los triduos quedan fuera', () => {
  const types = buildHomeAgendaTypes({ items, today: '2026-11-30', now, colorsById })
  const { kissing } = types
  assert.deepEqual(kissing.days.map((day) => day.date), ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'])
  assert.equal(kissing.days[4].isFeast, true)
  assert.equal(kissing.rows[0].label, 'Besamanos Magno de Estepa')
  assert.equal(kissing.rows[0].tag, '2 imágenes')
  assert.equal(kissing.rows.length, 3)
  const nieves = kissing.rows.find((row) => row.key === 'devotions:nieves')
  assert.deepEqual([nieves.from, nieves.to], [2, 5])
  assert.equal(nieves.color.bg, '#B08D3C')
  assert.equal(kissing.routeHref, '/agenda-cofrade/besamanos-inmaculada')
  assert.ok(!kissing.rows.some((row) => /Triduo/.test(row.label)))
})

test('rosarios: al alba antes de las 10:00 y vespertino con el color de su hermandad', () => {
  const types = buildHomeAgendaTypes({ items, today: '2026-11-30', now, colorsById })
  assert.deepEqual(types.rosaries.map((card) => card.mood), ['dawn', 'evening'])
  assert.equal(types.rosaries[1].color.bg, '#111111')
})

test('los accesos por tipo son enlaces a páginas indexables', () => {
  const types = buildHomeAgendaTypes({ items, today: '2026-11-30', now, colorsById })
  assert.deepEqual(types.links.map((link) => link.href), ['/procesiones-de-gloria', '/agenda-cofrade/besamanos', '/agenda-cofrade/rosarios'])
  assert.equal(buildHomeAgendaTypes({ items: [], today: '2026-11-30', now, colorsById }), null)
})

test('color: sin colores registrados, azul de Hilo; texto legible sobre colores claros', () => {
  assert.deepEqual(itemColor({ brotherhoodId: 'x' }, colorsById), { bg: '#112339', fg: '#FFFFFF', hasOwn: false })
  assert.equal(readableOn('#66B8D4'), '#112339')
  assert.equal(readableOn('#3A1F4D'), '#FFFFFF')
})

test('la portada pinta el bloque en el servidor, tras la agenda inmediata', () => {
  const home = read('components/HomePageV2.js')
  const component = read('components/HomeAgendaTypes.js')
  assert.ok(home.indexOf('<HomeAgendaNow') < home.indexOf('<HomeAgendaTypes'))
  assert.doesNotMatch(component, /'use client'/)
})

// 30/11/2026: el Postigo salía en «Salidas» y en «Destacados».
test('una salida destacada no se repite en Salidas; la parrilla con una sola pasa a tarjeta', async () => {
  const { withoutHighlightedOutings } = await import('../lib/home-agenda-types.js')
  const types = buildHomeAgendaTypes({ items, today: '2026-11-30', now, colorsById })
  const without = withoutHighlightedOutings(types, new Set(['postigo', 'lebrija']))
  assert.equal(without.outings.length, 1)
  assert.equal(without.outings[0].date, '2026-12-08')
  assert.equal(without.outings[0].total, 2)
  const onlyOne = withoutHighlightedOutings(types, new Set(['postigo', 'lebrija', 'umbrete']))
  assert.equal(onlyOne.outings[0].mode, 'card')
  const none = withoutHighlightedOutings(types, new Set(['postigo', 'lebrija', 'umbrete', 'estepa']))
  assert.equal(none.outings.length, 0)
  assert.ok(!none.links.some((link) => link.key === 'outings'))
  assert.equal(withoutHighlightedOutings(types, new Set()), types)
})

test('rosarios y salidas llevan la foto del acto o del titular y el escudo de la banda', async () => {
  const { bandSlugs, withBandLogos } = await import('../lib/home-agenda-types.js')
  const withPhoto = [...items, item({ id: 'esperanza', key: 'rosaries:esperanza', category: 'rosaries', title: 'Rosario de la Esperanza', date: '2026-12-13', startTime: '18:00', imagePath: 'https://x/esperanza.jpg', imageKind: 'photo', imageAlt: 'Fotografía de la Esperanza', music: [{ name: 'Oliva de Salteras', href: '/bandas/oliva-de-salteras' }] })]
  const types = buildHomeAgendaTypes({ items: withPhoto, today: '2026-11-30', now, colorsById })
  const rosary = types.rosaries.find((card) => card.id === 'esperanza')
  assert.deepEqual(rosary.photo, { path: 'https://x/esperanza.jpg', alt: 'Fotografía de la Esperanza', fit: 'cover' })
  assert.equal(types.rosaries.find((card) => card.id === 'arahal').photo, null)
  assert.deepEqual(bandSlugs(types).sort(), ['maestro-tejera', 'oliva-de-salteras'])
  const logos = withBandLogos(types, { 'oliva-de-salteras': { logoPath: 'https://x/oliva.png', background: '' } })
  assert.equal(logos.rosaries.find((card) => card.id === 'esperanza').bands[0].logoPath, 'https://x/oliva.png')
  const component = read('components/HomeAgendaTypes.js')
  assert.match(component, /<Photo photo=\{card\.photo\} \/>/)
  assert.match(component, /band\.logoPath/)
})

test('desde el 9 no se anuncia la ruta de Inmaculada si solo quedan otros besamanos', () => {
  const other = item({ id: 'otro', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos de Santa Lucía', date: '2026-12-13' })
  const clock = new Date('2026-12-11T20:20:00Z')
  const input = { items: [other], today: '2026-12-11', now: clock }
  assert.equal(buildHomeAgendaTypes(input).kissing.routeHref, '')
  const pending = { ...other, title: 'Besamanos de la Inmaculada' }
  assert.equal(buildHomeAgendaTypes({ ...input, items: [pending] }).kissing.routeHref, '/agenda-cofrade/besamanos-inmaculada')
})
