import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crewCallsForPeriod, crewPeriodRange } from '../lib/agenda-crew-period.js'
import { buildHomeCrewCalls } from '../lib/home-crew-calls.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const call = (id, date, extra = {}) => ({ id, date, title: `Igualá ${id}`, eventTypeLabel: 'Igualá', brotherhoodName: 'Hermandad', municipality: 'Sevilla', startTime: '21:00', detailHref: `/igualas-y-ensayos/${id}`, dateParts: { weekdayLabel: 'Sábado, 5 de diciembre' }, ...extra })

test('Hoy, Mañana y Fin de semana cuentan las igualás de su periodo', () => {
  // 1/12/2026 es martes: el fin de semana es 5 y 6 de diciembre.
  assert.deepEqual(crewPeriodRange('weekend', '2026-12-01'), ['2026-12-05', '2026-12-06'])
  assert.deepEqual(crewPeriodRange('tomorrow', '2026-12-01'), ['2026-12-02', '2026-12-02'])
  const events = [call('a', '2026-12-01'), call('b', '2026-12-02'), call('c', '2026-12-05'), call('d', '2026-12-06', { eventStatus: 'cancelled' })]
  assert.deepEqual(crewCallsForPeriod(events, { period: 'today', today: '2026-12-01' }).map((item) => item.id), ['a'])
  assert.deepEqual(crewCallsForPeriod(events, { period: 'tomorrow', today: '2026-12-01' }).map((item) => item.id), ['b'])
  const weekend = crewCallsForPeriod(events, { period: 'weekend', today: '2026-12-01' })
  assert.deepEqual(weekend.map((item) => item.id), ['c'])
  assert.equal(weekend[0].weekday, 'Sábado')
  assert.equal(weekend[0].href, '/igualas-y-ensayos/c')
  assert.deepEqual(crewCallsForPeriod(events, { period: 'advent', today: '2026-12-01' }), [])
  for (const page of ['hoy', 'manana', 'fin-de-semana']) assert.match(read(`app/agenda-cofrade/${page}/page.js`), /crewCalls=\{crewCalls\}/, page)
})

test('la portada cuenta todas las igualás próximas, no solo las 40 de su caché', () => {
  const events = [call('a', '2026-12-03'), call('b', '2026-12-04')]
  const dates = ['2026-11-30', '2026-12-03', '2026-12-04', '2026-12-10', '2027-01-09']
  const calls = buildHomeCrewCalls(events, { now: new Date('2026-12-01T10:00:00Z'), upcomingDates: dates })
  assert.equal(calls.total, 4)
  assert.equal(buildHomeCrewCalls(events, { now: new Date('2026-12-01T10:00:00Z') }).total, 2)
})

test('etiquetas de la Agenda sin partir y navegaciones con nombres distintos', () => {
  assert.match(read('components/AgendaCofradeDirectoryMobile.module.css'), /\.directory \.cardFacts b \{ flex: 0 0 auto; white-space: nowrap; \}/)
  assert.match(read('components/HomeHero.js'), /aria-label="Atajos de la portada"/)
  assert.match(read('components/HiloTabBar.js'), /aria-label="Barra de navegación"/)
})
