import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { activeLocalities, agendaTypeLinks, buildTerritorialNavigation, evergreenLocalities, territorialGuideHref } from '../lib/territorial-navigation.js'

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

const NOW = new Date('2026-12-06T10:00:00Z')
const TODAY = '2026-12-06'
const agenda = (municipality, date, extra = {}) => ({ municipality, date, isUpcoming: true, isCancelled: false, ...extra })
const brotherhood = (slug, localidad) => ({ id: slug, slug, localidad })

test('el enlace de la guía usa la ruta municipal existente', () => {
  assert.equal(territorialGuideHref('dos-hermanas'), '/agenda-cofrade/localidad/dos-hermanas')
  assert.equal(territorialGuideHref(''), '')
})

test('prioriza las localidades con citas en 14 días y cuenta solo las vigentes', () => {
  const places = buildTerritorialNavigation({
    today: TODAY,
    now: NOW,
    agendaItems: [
      agenda('Utrera', '2026-12-08'),
      agenda('Utrera', '2026-12-10'),
      agenda('Dos Hermanas', '2026-12-12'),
      agenda('Dos Hermanas', '2027-02-01'), // fuera de la ventana: no suma
      agenda('Écija', '2026-12-09', { isCancelled: true }), // suspendida: no suma
    ],
    crewEvents: [{ municipality: 'Dos Hermanas', date: '2026-12-07', isUpcoming: true }],
    brotherhoods: [brotherhood('a', 'Utrera'), brotherhood('b', 'Dos Hermanas'), brotherhood('c', 'Dos Hermanas'), brotherhood('d', 'Écija')],
  })
  const bySlug = Object.fromEntries(places.map((place) => [place.slug, place]))
  assert.equal(bySlug['dos-hermanas'].upcoming, 2)
  assert.equal(bySlug['dos-hermanas'].nextDate, '2026-12-07')
  assert.equal(bySlug.utrera.upcoming, 2)
  assert.equal(bySlug.ecija.upcoming, 0)
  // Empate a 2 citas: decide el número de Hermandades.
  assert.deepEqual(places.map((place) => place.slug), ['dos-hermanas', 'utrera', 'ecija'])
  assert.deepEqual(activeLocalities(places).map((place) => place.slug), ['dos-hermanas', 'utrera'])
})

test('Sevilla capital se identifica igual desde la Agenda y desde las Hermandades', () => {
  const places = buildTerritorialNavigation({
    today: TODAY,
    now: NOW,
    agendaItems: [agenda('Sevilla', '2026-12-08')],
    brotherhoods: [brotherhood('baratillo', 'Sevilla')],
  })
  assert.equal(places.length, 1)
  assert.equal(places[0].slug, 'sevilla-capital')
  assert.equal(places[0].label, 'Sevilla capital')
  assert.equal(places[0].href, '/agenda-cofrade/localidad/sevilla-capital')
})

test('el índice completo solo enlaza guías permanentes (con Hermandad), Sevilla primero', () => {
  const places = buildTerritorialNavigation({
    today: TODAY,
    now: NOW,
    agendaItems: [agenda('Tomares', '2026-12-08')], // guía solo temporal (noindex)
    brotherhoods: [brotherhood('a', 'Utrera'), brotherhood('b', 'Sevilla'), brotherhood('c', 'Écija')],
  })
  assert.equal(places.find((place) => place.slug === 'tomares').evergreen, false)
  assert.deepEqual(evergreenLocalities(places).map((place) => place.slug), ['sevilla-capital', 'ecija', 'utrera'])
})

test('sin citas ni Hermandades no hay guía que enlazar', () => {
  const places = buildTerritorialNavigation({
    today: TODAY,
    now: NOW,
    agendaItems: [agenda('Lebrija', '2026-11-01', { isUpcoming: false })],
  })
  assert.deepEqual(places, [])
})

test('la Agenda enlaza guías y calendarios por tipo desde el HTML del servidor', async () => {
  const page = await source('app/agenda-cofrade/page.js')
  assert.match(page, /<TerritorialExplorer places=\{places\} types=\{agendaTypeLinks\(/)
  assert.match(page, /getIndexableBrotherhoodDirectory\(\)\.catch/)
  const component = await source('components/TerritorialExplorer.js')
  assert.doesNotMatch(component, /'use client'/)
  assert.match(component, /id="localidades"/)
  assert.match(component, /<Link href=\{place\.href\}/)
  assert.match(component, /<Link href=\{type\.href\}/)
})

test('cada calendario por tipo existe y está en el sitemap', async () => {
  const sitemap = await source('app/sitemap.js')
  for (const { href, label } of agendaTypeLinks(2027)) {
    assert.ok(label)
    assert.ok(sitemap.includes(`absoluteUrl('${href}')`), href)
    await source(`app${href}/page.js`)
  }
  assert.equal(agendaTypeLinks(2027).find((type) => type.href.endsWith('/cuaresma')).label, 'Cuaresma 2027')
  assert.equal(agendaTypeLinks().find((type) => type.href.endsWith('/cuaresma')).label, 'Cuaresma')
})

test('la localidad de cada acto de la Agenda enlaza su guía', async () => {
  const agendaList = await source('components/AgendaActSheet.js')
  // HC-AGENDA-DIA-07: la ficha enlaza la guía local desde el hilo del acto.
  assert.match(agendaList, /<AgendaEventThread item=\{item\} includeMunicipality \/>/)
})
