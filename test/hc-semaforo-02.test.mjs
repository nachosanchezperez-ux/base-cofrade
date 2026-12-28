import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  buildBandReadiness, buildBrotherhoodReadiness, daysFromText, filterReadiness, readinessLight, summarizeChecks, BROTHERHOOD_CHECKS,
} from '../lib/holy-week-readiness.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const hermandad = (id, extra = {}) => ({ id, slug: `h-${id}`, name: id, municipality: 'Écija', province: 'Sevilla', processionDay: '', crest: true, ...extra })
const states = (item) => Object.fromEntries(item.checks.map((check) => [check.key, check.state]))
const period = (extra) => ({ id: 'p', brotherhood_entity_id: 'a', band_entity_id: 'b', step_entity_id: 's', outing_type: 'Jueves Santo', is_current: false, year_from: null, year_to: null, ...extra })

test('rojo desde tres datos que faltan; un dato de 2026 no baja el color', () => {
  const checks = (...list) => list.map((state) => ({ state }))
  assert.equal(readinessLight(checks('ok', 'ref', 'ref')), 'green')
  assert.equal(readinessLight(checks('missing', 'missing', 'ref')), 'amber')
  assert.equal(readinessLight(checks('missing', 'missing', 'missing')), 'red')
})

test('distingue lo confirmado para 2027 de lo que solo consta en 2026', () => {
  const [item] = buildBrotherhoodReadiness({
    brotherhoods: [hermandad('a')],
    steps: [{ brotherhood_entity_id: 'a', date_to: null }],
    periods: [period({ year_from: 2026, year_to: 2026 })],
    outings: [
      { brotherhood_entity_id: 'a', outing_date: '2026-04-02', outing_type: 'Jueves Santo', departure_time: '19:00', route_summary: 'Santiago → Plaza → Mayor → Santiago' },
      { brotherhood_entity_id: 'a', outing_date: '2027-03-25', outing_type: 'Jueves Santo', departure_time: null },
    ],
  })
  assert.deepEqual(states(item), { pasos: 'ok', banda: 'ref', horario: 'ref', recorrido: 'ref', tunica: 'missing', escudo: 'ok' })
  assert.deepEqual(item.days, ['jueves-santo'])
  assert.equal(item.light, 'amber')
})

test('un resumen genérico no es un recorrido; las calles guardadas aparte sí', () => {
  const recorrido = (extra) => states(buildBrotherhoodReadiness({
    brotherhoods: [hermandad('a')],
    outings: [{ brotherhood_entity_id: 'a', outing_date: '2026-04-02', outing_type: 'Jueves Santo', ...extra }],
  })[0]).recorrido
  assert.equal(recorrido({ route_summary: 'Itinerario oficial con tránsito por la Carrera Oficial.' }), 'missing')
  assert.equal(recorrido({ route_summary: 'Recaredo · Carrera Oficial · Recaredo.', route: { itineraries: [{ points: [{}, {}, {}, {}] }] } }), 'ref')
})

test('un acompañamiento de Gloria no cuenta como banda de Semana Santa', () => {
  const [item] = buildBrotherhoodReadiness({ brotherhoods: [hermandad('a')], periods: [period({ outing_type: 'Procesión de Gloria', is_current: true })] })
  assert.equal(states(item).banda, 'missing')
})

test('a una cofradía que sale en silencio no se le pide banda', () => {
  const [item] = buildBrotherhoodReadiness({ brotherhoods: [hermandad('g', { slug: 'hermandad-del-gran-poder-sevilla' })] })
  assert.equal(item.silent, true)
  assert.equal(states(item).banda, 'ok')
})

test('la jornada escrita en la ficha solo se usa si nada la fija', () => {
  assert.deepEqual(daysFromText('Madrugá del Viernes Santo'), ['madrugada'])
  assert.deepEqual(daysFromText('Domingo de Ramos y Viernes Santo'), ['domingo-de-ramos', 'viernes-santo'])
  assert.deepEqual(daysFromText('Septiembre'), [])
})

test('entran las Bandas con contrato para 2027 o que tocaron en 2026, y primero las de más cofradías', () => {
  const band = (id) => ({ id, name: id, municipality: 'Sevilla', province: 'Sevilla' })
  const list = buildBandReadiness({
    bands: ['una', 'dos', 'pasada', 'antigua', 'gloria'].map(band),
    periods: [
      period({ band_entity_id: 'una', is_current: true }),
      period({ band_entity_id: 'dos', is_current: true }), period({ band_entity_id: 'dos', brotherhood_entity_id: 'c', step_entity_id: 't', year_from: 2027 }),
      period({ band_entity_id: 'pasada', year_from: 2026, year_to: 2026 }),
      period({ band_entity_id: 'antigua', year_from: 2004, year_to: 2018 }),
      period({ band_entity_id: 'gloria', outing_type: 'Gloria', is_current: true }),
    ],
  })
  assert.deepEqual(list.map((item) => [item.name, item.contracts, states(item).contrato]), [['dos', 2, 'ok'], ['una', 1, 'ok'], ['pasada', 0, 'ref']])
})

test('los filtros y el resumen cuentan lo mismo', () => {
  const list = buildBrotherhoodReadiness({ brotherhoods: [hermandad('a'), hermandad('b', { municipality: 'Sevilla', crest: false }), hermandad('c', { province: 'Cádiz' })] })
  const escudo = summarizeChecks(list, BROTHERHOOD_CHECKS).find((check) => check.key === 'escudo')
  assert.deepEqual([escudo.ok, escudo.missing], [2, 1])
  assert.deepEqual(filterReadiness(list, { pending: 'escudo' }).map((item) => item.name), ['b'])
  assert.deepEqual(['capital', 'provincia', 'fuera'].map((area) => filterReadiness(list, { area }).map((item) => item.name).join()), ['b', 'a', 'c'])
  assert.equal(filterReadiness(list, { q: 'ecija' }).length, 2)
})

test('la vista de Semana Santa solo lee y va tras la sesión del Panel', () => {
  const loader = read('lib/panel/holy-week-readiness.js')
  const view = read('app/panel/(protected)/datos/semaforo/HolyWeekView.js')
  const page = read('app/panel/(protected)/datos/semaforo/page.js')
  assert.match(loader, /^import 'server-only'/)
  for (const source of [loader, view]) assert.doesNotMatch(source, /\.(insert|update|upsert|delete)\(|'use server'/)
  assert.ok(page.indexOf('await requirePanelUser()') < page.indexOf('<HolyWeekView'))
})
