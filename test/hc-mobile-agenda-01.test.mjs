import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  crewDirectoryInitialView,
  crewFiltersFromSearch,
  crewFiltersToSearch,
  crewQuickTypeMatches,
  crewWhenMatches,
  previewMonthGroups,
  sortMonthOptions,
} from '../lib/crew-directory-view.js'
import { withoutAgendaKeys } from '../lib/home-agenda-types.js'
import { homeAgendaVisibleKeys } from '../lib/home-agenda-now.js'
import { agendaRelativeDayLabel, readSavedAgendaFilter, sanitizeSavedAgendaFilter, savedAgendaFilterLabel, writeSavedAgendaFilter } from '../lib/agenda-saved-filter.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

function crew(id, date, extra = {}) {
  return { id, anchor: `convocatoria-${id}`, date, monthKey: date.slice(0, 7), monthLabel: `MES ${date.slice(0, 7)}`, isUpcoming: date >= '2026-12-09', eventType: 'iguala', steps: [], agents: [], brotherhoodId: 'h', brotherhoodName: 'H', municipalityId: 'm', municipality: 'Sevilla', ...extra }
}

test('igualás: los meses del filtro van en orden de calendario, no alfabético', () => {
  const options = [{ value: '2027-04', label: 'ABRIL DE 2027' }, { value: '2026-12', label: 'DICIEMBRE DE 2026' }, { value: '2027-01', label: 'ENERO DE 2027' }]
  assert.deepEqual(sortMonthOptions(options).map((item) => item.value), ['2026-12', '2027-01', '2027-04'])
  assert.deepEqual(sortMonthOptions(options, { descending: true }).map((item) => item.value), ['2027-04', '2027-01', '2026-12'])
})

test('igualás: filtros rápidos de tipo (igualá, ensayo, otras) y de fecha', () => {
  assert.equal(crewQuickTypeMatches('iguala', 'iguala'), true)
  assert.equal(crewQuickTypeMatches('ensayo', 'iguala'), false)
  assert.equal(crewQuickTypeMatches('muda', 'otras'), true)
  assert.equal(crewQuickTypeMatches('ensayo', 'otras'), false)
  assert.equal(crewWhenMatches('2026-12-15', 'semana', '2026-12-09'), true)
  assert.equal(crewWhenMatches('2026-12-16', 'semana', '2026-12-09'), false)
  assert.equal(crewWhenMatches('2027-01-07', 'mes', '2026-12-09'), true)
  assert.equal(crewWhenMatches('2027-01-08', 'mes', '2026-12-09'), false)
})

test('igualás: los filtros rápidos viven en la URL y se leen de vuelta', () => {
  const search = crewFiltersToSearch('?utm=x', { quickType: 'ensayo', when: 'semana', place: 'coria-del-rio', day: '', phase: 'archive' })
  assert.equal(search, '?utm=x&tipo=ensayo&cuando=semana&localidad=coria-del-rio&fase=historico')
  assert.deepEqual(crewFiltersFromSearch(search), { quickType: 'ensayo', when: 'semana', place: 'coria-del-rio', day: '', phase: 'archive' })
  assert.deepEqual(crewFiltersFromSearch('?tipo=<script>&dia=mañana'), { quickType: 'all', when: 'all', place: '', day: '', phase: 'upcoming' })
  assert.equal(crewFiltersToSearch('?tipo=iguala', {}), '')
})

test('igualás: la página trae la destacada y la primera parte de cada mes; el resumen cuenta todas', () => {
  const december = Array.from({ length: 10 }, (_, index) => crew(`d${index}`, `2026-12-${String(10 + index).padStart(2, '0')}`))
  const january = Array.from({ length: 7 }, (_, index) => crew(`e${index}`, `2027-01-${String(10 + index).padStart(2, '0')}`))
  const past = [crew('p1', '2026-11-01')]
  const view = crewDirectoryInitialView([...past, ...december, ...january], { today: '2026-12-09' })
  // Destacada + 6 de diciembre (quedan 9 sin ella: se pliegan) + las 7 de enero (≤ 7, enteras).
  assert.equal(view.events.length, 1 + 6 + 7)
  assert.equal(view.events[0].id, 'd0')
  assert.equal(view.summary.upcomingCount, 17)
  assert.equal(view.summary.archivedCount, 1)
  assert.deepEqual(view.summary.monthTotals, { '2026-12': 9, '2027-01': 7 })
  assert.equal(view.summary.complete, false)
  assert.equal(view.summary.calendarDays.length, 14)
  // El cliente pinta lo mismo con los totales del resumen: «ver las 3 restantes».
  const groups = [{ key: '2026-12', items: view.events.slice(1, 7) }, { key: '2027-01', items: view.events.slice(7) }]
  const preview = previewMonthGroups(groups, { totals: new Map(Object.entries(view.summary.monthTotals)) })
  assert.deepEqual(preview.map((group) => [group.shown.length, group.hidden, group.total]), [[6, 3, 9], [7, 0, 7]])
  // Un mes abierto sin datos aún: sigue contando las que faltan («Cargando…»).
  const opened = previewMonthGroups(groups, { expanded: new Set(['2026-12']), totals: new Map(Object.entries(view.summary.monthTotals)) })
  assert.deepEqual([opened[0].shown.length, opened[0].hidden], [6, 3])
})

test('igualás: con todas las convocatorias en la página, el resumen lo dice', () => {
  const view = crewDirectoryInitialView([crew('a', '2026-12-10'), crew('b', '2026-12-11')], { today: '2026-12-09' })
  assert.equal(view.summary.complete, true)
})

test('igualás: el directorio pide el resto al filtrar, abrir un mes, ir al histórico o seguir un enlace', () => {
  const source = read('components/CrewEventDirectory.js')
  assert.match(source, /const needsAll = hasFilters \|\| phase === 'archive' \|\| followed\.length > 0/)
  assert.match(source, /if \(needsAll && loadState === 'partial'\) loadAll\(\)/)
  assert.match(source, /if \(!complete\) loadAll\(\)/)
  assert.match(source, /function openMonth\(key\) \{\s*setExpanded[\s\S]*?loadAll\(\)/)
  assert.match(source, /Reintentar/)
  // El resto llega en segundo plano tras pintar, salvo con «ahorro de datos».
  assert.match(source, /navigator\.connection\?\.saveData/)
  assert.match(source, /requestIdleCallback/)
  // La tarjeta distingue igualá de ensayo.
  assert.match(source, /className=\{styles\.typeTag\} data-type=\{event\.eventType\}/)
  const route = read('app/api/igualas-y-ensayos/route.js')
  assert.match(route, /X-Robots-Tag': 'noindex, nofollow'/)
  assert.match(read('app/robots.js'), /\/api\//)
})

test('portada: una tarjeta por acto; lo que ya enseña «Agenda cofrade» no se repite', () => {
  const card = (key, extra = {}) => ({ id: key.split(':')[1], key, isLive: false, ...extra })
  const types = {
    today: '2026-12-09',
    outings: [{ date: '2026-12-09', label: 'MIÉ 9 DIC', mode: 'grid', cards: [card('processions:a'), card('processions:b')], total: 2, href: '/agenda-cofrade/hoy', liveCount: 0 }],
    rosaries: [card('transfers:t1'), card('rosaries:r1')],
    kissing: { days: [], rows: [{ ...card('devotions:k1'), count: 1 }, { ...card('devotions:k2'), count: 1 }, { ...card('devotions:magno'), count: 4 }], total: 7, more: 0 },
    concerts: [card('concerts:c1')],
    links: [{ key: 'outings' }, { key: 'kissing' }, { key: 'rosaries' }, { key: 'concerts' }],
  }
  const result = withoutAgendaKeys(types, new Set(['processions:a', 'transfers:t1', 'devotions:k1', 'devotions:magno', 'concerts:c1']))
  assert.equal(result.outings[0].mode, 'card')
  assert.deepEqual(result.outings[0].cards.map((item) => item.key), ['processions:b'])
  assert.deepEqual(result.rosaries.map((item) => item.key), ['rosaries:r1'])
  // El besamanos conjunto (varias imágenes) se queda: no es una sola cita.
  assert.deepEqual(result.kissing.rows.map((item) => item.key), ['devotions:k2', 'devotions:magno'])
  assert.deepEqual(result.concerts, [])
  assert.deepEqual(result.links.map((link) => link.key), ['outings', 'kissing', 'rosaries'])
  assert.equal(withoutAgendaKeys(types, new Set()), types)

  const agenda = { defaultTab: 'today', tabs: [{ key: 'today', cards: [{ key: 'devotions:k1' }] }, { key: 'tomorrow', cards: [{ key: 'devotions:x' }] }], upcoming: [{ key: 'u1' }] }
  assert.deepEqual([...homeAgendaVisibleKeys(agenda)], ['devotions:k1'])
  assert.deepEqual([...homeAgendaVisibleKeys({ ...agenda, tabs: [{ key: 'today', cards: [] }] })], ['u1'])
  assert.match(read('components/HomePageV2.js'), /withoutAgendaKeys\(withoutHighlightedOutings\([\s\S]*homeAgendaVisibleKeys\(agendaNow\)\)/)
  assert.match(read('components/HomeAgendaNow.js'), /href=\{card\.eventHref \|\| card\.href\}/)
})

test('agenda: «Hoy» y «Mañana» delante de la fecha del día', () => {
  assert.equal(agendaRelativeDayLabel('2026-12-09', '2026-12-09'), 'Hoy')
  assert.equal(agendaRelativeDayLabel('2026-12-10', '2026-12-09'), 'Mañana')
  assert.equal(agendaRelativeDayLabel('2027-01-01', '2026-12-31'), 'Mañana')
  assert.equal(agendaRelativeDayLabel('2026-12-11', '2026-12-09'), '')
})

test('agenda: el último lugar y tipo se recuerdan saneados y se ofrecen, no se imponen', () => {
  const store = new Map()
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  assert.equal(writeSavedAgendaFilter(storage, { category: 'all', territory: 'all' }), null)
  assert.deepEqual(writeSavedAgendaFilter(storage, { category: 'devotions', territory: 'province', municipality: 'utrera' }), { category: 'devotions', territory: 'province', municipality: 'utrera' })
  assert.deepEqual(readSavedAgendaFilter(storage), { category: 'devotions', territory: 'province', municipality: 'utrera' })
  assert.equal(sanitizeSavedAgendaFilter({ category: 'x', territory: 'y' }), null)
  assert.equal(sanitizeSavedAgendaFilter({ territory: 'capital', municipality: 'utrera' }).municipality, '')
  assert.equal(savedAgendaFilterLabel(readSavedAgendaFilter(storage), { categoryLabel: () => 'Cultos y besamanos', municipalityLabel: () => 'Utrera' }), 'Utrera · Cultos y besamanos')
  const source = read('components/AgendaCofradeDirectoryV4.js')
  assert.match(source, /offerSavedFilter \? \(/)
  assert.match(source, /agendaRelativeDayLabel\(day\.date, today\)/)
})

test('conciertos sin banda (coros, villancicos) llegan a la Agenda', () => {
  const loader = read('lib/supabase/concert-events.js')
  assert.doesNotMatch(loader, /if \(!bands\.length\) return null/)
  assert.match(loader, /const primaryBand = bands\.find\(\(band\) => band\.isPrimary\) \|\| bands\[0\] \|\| null/)
  const agenda = read('lib/supabase/agenda-cofrade.js')
  assert.doesNotMatch(agenda, /Banda por confirmar/)
  assert.match(agenda, /actionLabel: hasBands \? 'Ver banda' : 'Ver acto'/)
})
