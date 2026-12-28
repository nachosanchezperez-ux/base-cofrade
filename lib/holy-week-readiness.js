// HC-SEMAFORO-02 · Estado de Semana Santa (lógica pura).
//
// ¿Está lista cada Hermandad de Penitencia y cada Banda para la próxima Semana
// Santa? Reutiliza las reglas del Programa de mano (jornada, horario, recorrido
// y música vigente) para que el Panel no diga una cosa y la web otra.

import {
  PROGRAMME_DAYS, PROGRAMME_YEAR, REFERENCE_YEAR, SILENT, normalizeSearch, periodYear, programmeMusicPeriods,
} from './holy-week-programme.js'
import { pairProvinceOutings, programmeSchedule } from './holy-week-programme-app.js'

const NON_HOLY_WEEK_MUSIC = /(gloria|rosario|eucarist|romer|corpus|triunfal|extraordinari|cruz de mayo|cuaresma|traslado|patronal)/

export const BROTHERHOOD_CHECKS = [
  { key: 'pasos', label: 'Pasos', path: 'pasos' },
  { key: 'banda', label: 'Banda', path: 'pasos' },
  { key: 'horario', label: 'Horario', path: 'salidas' },
  { key: 'recorrido', label: 'Recorrido', path: 'salidas' },
  { key: 'tunica', label: 'Túnica', path: 'habito' },
  { key: 'escudo', label: 'Escudo', path: '' },
]

export const BAND_CHECKS = [
  { key: 'contrato', label: 'Contrato', path: 'acompanamientos' },
  { key: 'direccion', label: 'Dirección', path: 'direccion' },
  { key: 'escudo', label: 'Logotipo', path: '' },
  { key: 'fundacion', label: 'Fundación', path: '' },
  { key: 'canales', label: 'Web o redes', path: 'canales' },
]

// ok: dato propio o de este año · ref: solo consta el de la última Semana Santa.
export const CHECK_STATES = {
  ok: 'Listo',
  ref: `Solo ${REFERENCE_YEAR}`,
  missing: 'Falta',
}

// «Solo 2026» no baja el color: en diciembre casi ningún horario oficial está
// publicado y teñiría de ámbar la lista entera. Se ve en su propia etiqueta.
export function readinessLight(checks = []) {
  const missing = checks.filter((check) => check.state === 'missing').length
  if (missing >= 3) return 'red'
  return missing ? 'amber' : 'green'
}

export function isHolyWeekPeriod(period = {}) {
  const type = normalizeSearch(period.outing_type)
  return !NON_HOLY_WEEK_MUSIC.test(type)
}

const isReferencePeriod = (period) => periodYear(period.year_to, period.date_to) === REFERENCE_YEAR

function groupBy(rows = [], key) {
  const groups = new Map()
  for (const row of rows) {
    if (!row[key]) continue
    if (!groups.has(row[key])) groups.set(row[key], [])
    groups.get(row[key]).push(row)
  }
  return groups
}

const state = (ok, ref = false) => ok ? 'ok' : ref ? 'ref' : 'missing'

function finish(item, definitions, states) {
  const checks = definitions.map((check) => ({ ...check, state: states[check.key] }))
  return { ...item, checks, missing: checks.filter((check) => check.state === 'missing').length, light: readinessLight(checks) }
}

const dayOrder = new Map(PROGRAMME_DAYS.map((day, index) => [day.id, index]))

// Jornada escrita en la ficha («Madrugá del Viernes Santo», «Domingo de Ramos y
// Viernes Santo»). Solo se usa si no hay ni programa ni salida que la fije.
export function daysFromText(text = '') {
  const value = normalizeSearch(text)
  if (!value) return []
  if (value.includes('madrug')) return ['madrugada']
  return PROGRAMME_DAYS.filter((day) => value.includes(normalizeSearch(day.name))).map((day) => day.id)
}

// Algunas salidas guardan las calles en `route.itineraries` y solo un resumen
// corto en `route_summary` (Los Negritos, San Pablo): también es recorrido.
function hasStreets(outing) {
  return (outing?.route?.itineraries || []).some((itinerary) => itinerary?.points?.length >= 4)
}

export function buildBrotherhoodReadiness({ brotherhoods = [], steps = [], periods = [], outings = [], habits = [] } = {}) {
  const holyWeek = periods.filter(isHolyWeekPeriod)
  const live = groupBy(programmeMusicPeriods(holyWeek, PROGRAMME_YEAR), 'brotherhood_entity_id')
  const reference = groupBy(holyWeek.filter(isReferencePeriod), 'brotherhood_entity_id')
  const stepsById = groupBy(steps.filter((step) => !step.date_to), 'brotherhood_entity_id')
  const outingsById = groupBy(outings, 'brotherhood_entity_id')
  const withHabit = new Set(habits.map((habit) => habit.brotherhood_entity_id))
  const programme = new Map()
  for (const day of PROGRAMME_DAYS) {
    for (const entry of day.entries || []) {
      const current = programme.get(entry.slug) || { days: [], times: null }
      current.days.push(day.id)
      current.times ||= entry.times || null
      programme.set(entry.slug, current)
    }
  }

  return brotherhoods.map((item) => {
    const planned = programme.get(item.slug)
    const pairs = pairProvinceOutings(outingsById.get(item.id) || [])
    const schedules = pairs.map((pair) => programmeSchedule({ ...pair, consejoTimes: planned?.times }))
    if (!pairs.length && planned?.times) schedules.push(programmeSchedule({ consejoTimes: planned.times }))
    const has = (test) => schedules.some(test)
    const dated = [...new Set([...(planned?.days || []), ...pairs.map((pair) => pair.dayId)])]
    const days = (dated.length ? dated : daysFromText(item.processionDay)).sort((a, b) => dayOrder.get(a) - dayOrder.get(b))
    return finish({ ...item, days, silent: SILENT[item.slug] === 'all' }, BROTHERHOOD_CHECKS, {
      pasos: state(stepsById.has(item.id)),
      // Un cortejo en silencio documentado no tiene banda que cargar.
      banda: state(live.has(item.id) || SILENT[item.slug] === 'all', reference.has(item.id)),
      horario: state(has((row) => row.timesSource === 'oficial'), has((row) => row.departure)),
      recorrido: state(
        has((row) => row.routeSource === 'oficial') || pairs.some((pair) => hasStreets(pair.current)),
        has((row) => row.routePoints.length) || pairs.some((pair) => hasStreets(pair.reference))
      ),
      tunica: state(withHabit.has(item.id)),
      escudo: state(item.crest),
    })
  }).sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name, 'es'))
}

// Bandas que tocan en Semana Santa: con contrato vigente para la próxima o que
// tocaron en la última. Las que solo constan en años anteriores no entran.
export function buildBandReadiness({ bands = [], periods = [], directors = [], channels = [] } = {}) {
  const holyWeek = periods.filter((period) => period.outing_type && isHolyWeekPeriod(period))
  const live = groupBy(programmeMusicPeriods(holyWeek, PROGRAMME_YEAR), 'band_entity_id')
  const reference = groupBy(holyWeek.filter(isReferencePeriod), 'band_entity_id')
  const withDirector = new Set(directors.map((row) => row.band_entity_id))
  const withChannel = new Set(channels.map((row) => row.entity_id))
  const brotherhoodsIn = (rows = []) => new Set(rows.map((row) => row.brotherhood_entity_id || row.public_brotherhood_name).filter(Boolean)).size

  return bands.filter((item) => live.has(item.id) || reference.has(item.id)).map((item) => finish({
    ...item,
    contracts: brotherhoodsIn(live.get(item.id)),
    referenceContracts: brotherhoodsIn(reference.get(item.id)),
  }, BAND_CHECKS, {
    contrato: state(live.has(item.id), true),
    direccion: state(withDirector.has(item.id)),
    escudo: state(item.logo),
    fundacion: state(item.foundation),
    canales: state(withChannel.has(item.id) || item.channel),
  })).sort((a, b) => b.contracts - a.contracts || b.referenceContracts - a.referenceContracts || b.missing - a.missing || a.name.localeCompare(b.name, 'es'))
}

export function summarizeChecks(items = [], definitions = []) {
  return definitions.map(({ key, label }) => {
    const count = (value) => items.filter((item) => item.checks.find((check) => check.key === key)?.state === value).length
    return { key, label, total: items.length, ok: count('ok'), ref: count('ref'), missing: count('missing') }
  })
}

export const READINESS_AREAS = { capital: 'Sevilla capital', provincia: 'Provincia de Sevilla', fuera: 'Fuera de Sevilla' }

export function readinessArea(item = {}) {
  if (item.province !== 'Sevilla') return 'fuera'
  return item.municipality === 'Sevilla' ? 'capital' : 'provincia'
}

// pending: «tunica» = le falta; «horario-ref» = solo consta el de la última Semana Santa.
export function filterReadiness(items = [], { color = '', area = '', day = '', pending = '', q = '' } = {}) {
  const needle = normalizeSearch(q)
  return items.filter((item) => (
    (!color || item.light === color)
    && (!area || readinessArea(item) === area)
    && (!day || item.days?.includes(day))
    && (!pending || item.checks.some((check) => pending === (check.state === 'ref' ? `${check.key}-ref` : check.key) && check.state !== 'ok'))
    && (!needle || normalizeSearch(`${item.name} ${item.municipality}`).includes(needle))
  ))
}

