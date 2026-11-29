import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildHomeTemporalAgenda } from '../lib/home-temporal-agenda.js'

function item(overrides = {}) {
  return {
    id: overrides.id || overrides.key,
    key: overrides.key,
    category: overrides.category || 'devotions',
    date: overrides.date,
    endDate: overrides.endDate || '',
    startTime: overrides.startTime || '',
    endTime: overrides.endTime || '',
    isUpcoming: overrides.isUpcoming ?? true,
    isCancelled: false,
    ...overrides,
  }
}

test('la Home prioriza en curso, después hoy, mañana y fin de semana', () => {
  const now = new Date('2026-09-25T16:00:00Z')
  const temporal = buildHomeTemporalAgenda({
    today: '2026-09-25',
    now,
    items: [
      item({ key: 'live', category: 'processions', date: '2026-09-25', startTime: '17:00', endTime: '20:30' }),
      item({ key: 'tomorrow', date: '2026-09-26', startTime: '10:00' }),
    ],
  })
  assert.equal(temporal.mode, 'live')
  assert.deepEqual(temporal.focusItems.map((entry) => entry.key), ['live'])
})

test('sin nada en curso avanza a lo que queda de hoy', () => {
  const temporal = buildHomeTemporalAgenda({
    today: '2026-09-25',
    now: new Date('2026-09-25T15:00:00Z'),
    items: [
      item({ key: 'past', date: '2026-09-25', startTime: '10:00', endTime: '11:00' }),
      item({ key: 'later', date: '2026-09-25', startTime: '20:00' }),
      item({ key: 'tomorrow', date: '2026-09-26', startTime: '10:00' }),
    ],
  })
  assert.equal(temporal.mode, 'today')
  assert.deepEqual(temporal.focusItems.map((entry) => entry.key), ['later'])
})

test('sin citas restantes hoy avanza a mañana y luego al fin de semana', () => {
  const tomorrow = buildHomeTemporalAgenda({
    today: '2026-09-25',
    now: new Date('2026-09-25T20:30:00Z'),
    items: [
      item({ key: 'tomorrow', date: '2026-09-26', startTime: '10:00' }),
      item({ key: 'sunday', date: '2026-09-27', startTime: '18:00' }),
    ],
  })
  assert.equal(tomorrow.mode, 'tomorrow')

  const weekend = buildHomeTemporalAgenda({
    today: '2026-09-25',
    now: new Date('2026-09-25T20:30:00Z'),
    items: [
      item({ key: 'sunday', date: '2026-09-27', startTime: '18:00' }),
    ],
  })
  assert.equal(weekend.mode, 'weekend')
})

test('los actos de varios días siguen disponibles mientras abarcan hoy', () => {
  const temporal = buildHomeTemporalAgenda({
    today: '2026-09-25',
    now: new Date('2026-09-25T18:00:00Z'),
    items: [
      item({ key: 'multi', date: '2026-09-24', endDate: '2026-09-26' }),
    ],
  })
  assert.equal(temporal.mode, 'today')
  assert.equal(temporal.remainingTodayItems.length, 1)
})


test('un acto multidia usa la fecha y horario de la jornada actual', () => {
  const temporal = buildHomeTemporalAgenda({
    today: '2026-09-26',
    now: new Date('2026-09-26T16:20:00Z'),
    items: [
      item({
        key: 'sed',
        category: 'devotions',
        categoryLabel: 'Besamanos',
        date: '2026-09-25',
        endDate: '2026-09-27',
        daySchedules: [
          { celebrationDate: '2026-09-25', timeText: 'Al finalizar la Misa de las 20:00' },
          { celebrationDate: '2026-09-26', startTime: '09:00', timeText: '09:00–14:00 y 17:00–21:00' },
          { celebrationDate: '2026-09-27', startTime: '09:00', timeText: '09:00–14:00 y 17:00–21:00' },
        ],
      }),
      item({ key: 'valvanera', category: 'processions', date: '2026-09-26', startTime: '18:30' }),
    ],
  })

  assert.equal(temporal.mode, 'today')
  assert.deepEqual(temporal.focusItems.map((entry) => entry.key), ['sed', 'valvanera'])
  const sed = temporal.focusItems.find((entry) => entry.key === 'sed')
  assert.equal(sed.temporalDate, '2026-09-26')
  assert.equal(sed.temporalDateInfo.weekdayLabel, 'Sábado, 26 de septiembre')
  assert.equal(sed.timeText, '09:00–14:00 y 17:00–21:00')
  assert.equal(sed.endTime, '21:00')
})


test('la Home da jerarquía visual a fecha y hora de la Agenda en móvil', () => {
  const component = readFileSync(new URL('../components/HomeAgendaNow.js', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../components/HomeAgendaNow.module.css', import.meta.url), 'utf8')

  assert.match(component, /className=\{styles\.leafDay\}/)
  assert.match(component, /className=\{styles\.time\}/)
  assert.match(component, /Horario por confirmar/)
  assert.match(styles, /\.leafDay \{[^}]*font-size: 28px/)
  assert.match(styles, /\.time \{[^}]*font-size: 22px/)
  assert.match(styles, /font-variant-numeric: tabular-nums/)
  assert.match(styles, /min-height: 44px/)
})

test('la portada antepone besamanos, certámenes y salidas al resto de cultos del día', () => {
  const temporal = buildHomeTemporalAgenda({
    today: '2026-10-24',
    now: new Date('2026-10-24T06:00:00Z'),
    items: [
      item({ key: 'triduo', title: 'Solemne Triduo', categoryLabel: 'Triduo', date: '2026-10-24', startTime: '09:30' }),
      item({ key: 'funcion', title: 'Función Principal', categoryLabel: 'Función', date: '2026-10-24', startTime: '12:00' }),
      item({ key: 'besamanos', title: 'Besamanos a la Virgen', categoryLabel: 'Besamanos', date: '2026-10-24', startTime: '10:30' }),
      item({ key: 'certamen', category: 'concerts', title: 'Certamen', date: '2026-10-24', startTime: '12:30' }),
      item({ key: 'procesion', category: 'processions', date: '2026-10-24', startTime: '18:00' }),
      item({ key: 'manana', category: 'processions', date: '2026-10-25', startTime: '08:00' }),
    ],
  })
  assert.deepEqual(temporal.remainingTodayItems.map((entry) => entry.key), ['besamanos', 'certamen', 'procesion', 'triduo', 'funcion'])
  assert.deepEqual(temporal.focusItems.map((entry) => entry.key), ['besamanos', 'certamen', 'procesion', 'triduo'])
  // Nunca se mezcla un día con otro.
  assert.deepEqual(temporal.closestItems.map((entry) => entry.key), ['besamanos', 'certamen', 'procesion'])
})

// Portada del 29/11/2026 a las 23:00: el concierto de las 13:00 seguía como
// primera «Próxima cita» mientras «Hoy» decía que no quedaba nada.
test('«Próximas citas» no incluye actos de hoy cuya hora ya pasó', () => {
  const temporal = buildHomeTemporalAgenda({
    today: '2026-11-29',
    now: new Date('2026-11-29T22:00:00Z'),
    items: [
      item({ key: 'concierto', date: '2026-11-29', startTime: '13:00' }),
      item({ key: 'culto-sin-hora', date: '2026-11-29' }),
      item({ key: 'triduo', date: '2026-12-01', startTime: '20:00' }),
      item({ key: 'besamanos', date: '2026-12-04' }),
    ],
  })
  assert.deepEqual(temporal.remainingTodayItems.map((entry) => entry.key), ['culto-sin-hora'])
  assert.deepEqual(temporal.closestItems.map((entry) => entry.key), ['culto-sin-hora', 'triduo', 'besamanos'])
  assert.ok(!temporal.closestItems.some((entry) => entry.key === 'concierto'))
})

test('un acto de hoy que aún no ha empezado sigue entre las próximas citas', () => {
  const temporal = buildHomeTemporalAgenda({
    today: '2026-11-29',
    now: new Date('2026-11-29T10:00:00Z'),
    items: [item({ key: 'concierto', date: '2026-11-29', startTime: '13:00' })],
  })
  assert.deepEqual(temporal.closestItems.map((entry) => entry.key), ['concierto'])
})
