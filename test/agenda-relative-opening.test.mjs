import test from 'node:test'
import assert from 'node:assert/strict'
import { agendaDaySessions, boardEntry, buildAgendaDayBoard } from '../lib/agenda-day-board.js'

const sat = '2026-12-19'
const sun = '2026-12-20'
const item = {
  key: 'devotions:prueba', category: 'devotions', categoryLabel: 'Besamanos',
  date: sat, endDate: sun, daySchedules: [
    { celebrationDate: sat, timeText: 'Tras la misa de las 19:30' },
    { celebrationDate: sun, timeText: 'Tras la Solemne Función de las 11:30 y de 16:30 a 19:00' },
  ],
}
const at = (date, time) => new Date(date + 'T' + time + ':00+01:00')

test('La misa solo da una referencia, sin abrir ni cerrar por una duración supuesta', () => {
  assert.deepEqual(agendaDaySessions(item, sat), [])
  for (const time of ['10:00', '19:30', '21:00']) {
    const entry = boardEntry(item, sat, at(sat, time))
    assert.equal(entry.state.kind, 'relative')
    assert.equal(entry.statusLabel, item.daySchedules[0].timeText)
  }
  assert.equal(boardEntry(item, sat, at(sun, '09:00')).state.kind, 'ended')
})

test('El resumen del domingo incluye el turno tras la función y el de tarde', () => {
  assert.deepEqual(agendaDaySessions(item, sun), [{ start: 990, end: 1140 }])
  for (const now of [at(sat, '11:00'), at(sun, '11:30'), at(sun, '16:29')]) {
    const board = buildAgendaDayBoard([item], { day: sun, now })
    assert.equal(board.groups[0].key, 'morning')
    assert.equal(board.groups[0].rows[0].statusLabel, item.daySchedules[1].timeText)
  }
  assert.equal(boardEntry(item, sun, at(sun, '16:30')).statusLabel, 'Hasta las 19:00')
  assert.equal(boardEntry(item, sun, at(sun, '19:00')).state.kind, 'ended')
})

test('Se conservan los horarios literales sin hora y los intervalos normales con misa', () => {
  const relative = { ...item, daySchedules: [], timeText: 'Al finalizar la Eucaristía' }
  const now = at(sat, '12:00')
  assert.equal(buildAgendaDayBoard([relative], { day: sat, now }).groups[0].key, 'relative')
  const normal = { ...relative, timeText: '11:00–14:00 (misa 12:30) y 17:30–20:30' }
  assert.equal(boardEntry(normal, sat, now).detailLabel, 'Reabre a las 17:30')
  assert.equal(boardEntry(normal, sat, at(sat, '16:00')).statusLabel, 'Reabre a las 17:30')
})

test('Las mismas expresiones relativas que el marcado de eventos dan una referencia, no una apertura', () => {
  const now = at(sat, '12:00')
  for (const timeText of ['Tras el rezo del Santo Rosario y la Salve de las 20:30', 'Al término del Rosario Vespertino', 'Al finalizar el Solemne Triduo', 'A continuación de la Eucaristía de las 20:00', 'Después de la misa de las 10:00 h · hasta finalizar la fila de devotos']) {
    const entry = boardEntry({ ...item, daySchedules: [], timeText }, sat, now)
    assert.equal(entry.state.kind, 'relative', timeText)
    assert.equal(entry.statusLabel, timeText)
  }
  // Una franja que empieza por la hora sigue siendo una apertura normal.
  assert.notEqual(boardEntry({ ...item, daySchedules: [], timeText: '18:00 h Eucaristía · a continuación Rosario Vespertino' }, sat, now).state.kind, 'relative')
})
