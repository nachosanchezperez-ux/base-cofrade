import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { activeLocalities, buildTerritorialNavigation, evergreenLocalities, territorialGuideHref } from '../lib/territorial-navigation.js'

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

test('la Agenda pinta «Explora por localidades» en el HTML del servidor, con acceso desde la cabecera', async () => {
  const page = await source('app/agenda-cofrade/page.js')
  assert.match(page, /<TerritorialExplorer places=\{places\} \/>/)
  assert.match(page, /href="#localidades"/)
  const component = await source('components/TerritorialExplorer.js')
  assert.doesNotMatch(component, /'use client'/)
  assert.match(component, /id="localidades"/)
  assert.match(component, /<Link href=\{place\.href\}/)
})

test('la portada incluye el módulo compacto y enlaza al índice completo', async () => {
  const home = await source('components/HomePageV2.js')
  assert.match(home, /<TerritorialExplorer places=\{territorial\} variant="home"/)
  const component = await source('components/TerritorialExplorer.js')
  assert.match(component, /href="\/agenda-cofrade#localidades"/)
})

test('la localidad de cada acto de la Agenda y de «Próximamente» enlaza su guía', async () => {
  const agendaList = await source('components/AgendaCofradeDirectoryV4.js')
  assert.match(agendaList, /item\.municipalityHref \? <Link href=\{item\.municipalityHref\}/)
  const next = await source('components/BrotherhoodNextAppointment.js')
  assert.match(next, /municipalityHref \? <Link href=\{municipalityHref\}/)
})

test('la guía sigue el orden: citas, Semana Santa, Hermandades, Bandas, igualás y texto editorial', async () => {
  const hub = await source('components/MunicipalityAgendaHub.js')
  const order = ['id="proximas-citas"', 'id="semana-santa"', 'id="hermandades"', 'id="bandas"', 'id="igualas"', '<MunicipalityEditorialSpotlight']
  const positions = order.map((marker) => hub.indexOf(marker))
  positions.forEach((position, index) => assert.ok(position > 0, `falta ${order[index]}`))
  assert.deepEqual([...positions].sort((a, b) => a - b), positions)
  // Los calendarios vacíos no se muestran.
  assert.match(hub, /\.filter\(\(card\) => card\.count > 0\)/)
})
