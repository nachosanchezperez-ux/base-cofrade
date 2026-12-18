import test from 'node:test'
import assert from 'node:assert/strict'
import {
  agendaDayDetailLabel,
  agendaDayState,
  agendaDayStatusLabel,
  agendaDayUrgency,
  boardWeek,
  buildAgendaDayBoard,
  parseAgendaSessions,
} from '../lib/agenda-day-board.js'

// HC-AGENDA-DIA-01 · Tablero del día con horarios reales de la base (17/12/2026).
const noon = new Date('2026-12-17T11:10:00Z') // 12:10 en Madrid (UTC+1)
const lateNight = new Date('2026-12-17T22:57:00Z') // 23:57

const sessions = (text) => parseAgendaSessions(text).map((s) => `${s.start}-${s.end}`).join(',')

test('lee los tramos de los horarios tal como están escritos', () => {
  assert.equal(sessions('11:00–14:00 y 17:00–21:00'), '660-840,1020-1260')
  assert.equal(sessions('11:30–13:30 y 17:30–19:30 h'), '690-810,1050-1170')
  assert.equal(sessions('09:00–21:00 h (general)'), '540-1260')
  assert.equal(sessions('10:30–13:00 y 18:00–19:30'), '630-780,1080-1170')
  // Varias horas sueltas son pasos de un mismo acto.
  assert.equal(sessions('19:30 Rosario · 20:00 Santa Misa'), '1170-1260')
  assert.equal(sessions('19:00 h (rosario) · 19:30 h (triduo y eucaristía)'), '1140-1230')
  assert.equal(sessions('19:45'), '1185-null')
  assert.equal(sessions('Según calendario anual'), '')
})

const besamanos = {
  key: 'devotions:a', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Santa María de la Esperanza en su Soledad',
  date: '2026-12-15', endDate: '2026-12-18', timeText: '11:30–13:30 y 17:30–19:30 h', imagePath: '/escudo.png', imageKind: 'crest',
}

test('abierto, reabre y último día mañana', () => {
  const state = agendaDayState(besamanos, '2026-12-17', noon)
  assert.equal(state.kind, 'open')
  assert.equal(agendaDayStatusLabel(besamanos, state), 'Hasta las 13:30')
  assert.equal(agendaDayDetailLabel(besamanos, state, '2026-12-17', ''), 'Reabre a las 17:30')
  assert.equal(agendaDayUrgency(besamanos, '2026-12-17'), 'ultimo-dia-manana')
  const afternoon = agendaDayState(besamanos, '2026-12-17', new Date('2026-12-17T14:00:00Z')) // 15:00
  assert.equal(agendaDayStatusLabel(besamanos, afternoon), 'Reabre a las 17:30')
})

test('el horario del día manda en los cultos de varios días', () => {
  const item = { ...besamanos, timeText: '10:00–20:00', daySchedules: [{ celebrationDate: '2026-12-17', timeText: '18:00–19:30' }] }
  const state = agendaDayState(item, '2026-12-17', noon)
  assert.equal(state.kind, 'upcoming')
  assert.equal(agendaDayStatusLabel(item, state), 'Abre a las 18:00')
})

test('avisos: solo hoy en besamanos de un día; un triduo de un día no lleva aviso', () => {
  assert.equal(agendaDayUrgency({ categoryLabel: 'Besamanos', date: '2026-12-17', endDate: '2026-12-17' }, '2026-12-17'), 'solo-hoy')
  assert.equal(agendaDayUrgency({ categoryLabel: 'Triduo', category: 'devotions', date: '2026-12-17' }, '2026-12-17'), '')
  assert.equal(agendaDayUrgency({ categoryLabel: 'Triduo', date: '2026-12-15', endDate: '2026-12-17' }, '2026-12-17'), 'ultimo-dia')
})

test('salidas: hora de salida y «en la calle»', () => {
  const outing = { key: 'processions:x', category: 'processions', categoryLabel: 'Procesión', date: '2026-12-17', startTime: '19:00', endTime: '00:30' }
  assert.equal(agendaDayStatusLabel(outing, agendaDayState(outing, '2026-12-17', noon)), 'Sale a las 19:00')
  const evening = agendaDayState(outing, '2026-12-17', new Date('2026-12-17T22:30:00Z'))
  assert.equal(evening.kind, 'open')
  assert.equal(agendaDayStatusLabel(outing, evening), 'En la calle')
})

const day = [
  besamanos,
  { key: 'devotions:b', category: 'devotions', categoryLabel: 'Besamanos', title: 'Encarnación Dolorosa', date: '2026-12-17', endDate: '2026-12-20', timeText: '11:00–14:00 y 17:00–21:00', imageKind: 'fallback' },
  { key: 'devotions:c', category: 'devotions', categoryLabel: 'Besamanos', title: 'Devoto Besamanos de la Esperanza Coronada', date: '2026-12-17', endDate: '2026-12-19', timeText: '17:00–19:30 h', imagePath: 'foto.jpg', imageKind: 'photo' },
  { key: 'devotions:d', category: 'devotions', categoryLabel: 'Triduo', title: 'Triduo de la O', date: '2026-12-15', endDate: '2026-12-17', timeText: '20:00 Rosario · 20:30 Misa', imagePath: 'escudo.png', imageKind: 'crest' },
  { key: 'concerts:e', category: 'concerts', categoryLabel: 'Concierto', title: 'Candelá de la O', date: '2026-12-17', startTime: '21:45' },
  { key: 'devotions:f', category: 'devotions', categoryLabel: 'Función', title: 'Función', date: '2026-12-17' },
]

test('tablero de hoy: destacado con foto, grupos por estado y filas compactas', () => {
  const board = buildAgendaDayBoard(day, { day: '2026-12-17', now: noon })
  assert.equal(board.featured.key, 'devotions:c')
  assert.deepEqual(board.groups.map((group) => group.key), ['open', 'night', 'unknown'])
  assert.equal(board.groups[0].title, 'Abierto ahora')
  // Con escudo, tarjeta; sin foto ni escudo, fila.
  assert.deepEqual(board.groups[0].cards.map((entry) => entry.key), ['devotions:a'])
  assert.deepEqual(board.groups[0].rows.map((entry) => entry.key), ['devotions:b'])
  assert.deepEqual(board.groups[1].cards.map((entry) => entry.key), ['devotions:d'])
  assert.equal(board.groups[1].title, 'Esta noche')
})

test('de noche no hay destacado y otro día los grupos dicen «Por la…»', () => {
  const late = buildAgendaDayBoard(day, { day: '2026-12-17', now: lateNight })
  assert.equal(late.featured, null)
  assert.equal(late.groups.at(-1).key, 'ended')
  const tomorrow = buildAgendaDayBoard(day, { day: '2026-12-18', now: noon })
  assert.ok(!tomorrow.groups.some((group) => group.key === 'open'))
  assert.equal(tomorrow.groups[0].title, 'Por la mañana')
})

test('la tira de la semana empieza hoy', () => {
  assert.deepEqual(boardWeek('2026-12-17', 3).map((entry) => `${entry.weekday} ${entry.number}`), ['jueves 17', 'viernes 18', 'sábado 19'])
})

test('sin ?periodo abre en hoy; de noche, en el siguiente día con actos (HC-AGENDA-DIA-02)', async () => {
  const { defaultAgendaPeriod } = await import('../lib/agenda-day-board.js')
  assert.equal(defaultAgendaPeriod([{ date: '2026-12-15', endDate: '2026-12-20' }], '2026-12-18'), 'today')
  assert.equal(defaultAgendaPeriod([{ date: '2026-12-19' }], '2026-12-18'), 'tomorrow')
  assert.equal(defaultAgendaPeriod([{ date: '2026-12-21' }], '2026-12-18'), '2026-12-21')
  assert.equal(defaultAgendaPeriod([{ date: '2027-01-06' }], '2026-12-18'), 'upcoming')
})

test('escritorio: el tablero separa lo visual del horario sin cambiar el orden (HC-AGENDA-DIA-03)', async () => {
  const source = (await import('node:fs')).readFileSync(new URL('../components/AgendaDayBoard.js', import.meta.url), 'utf8')
  assert.match(source, /export function splitBoardGroups/)
  const css = (await import('node:fs')).readFileSync(new URL('../components/AgendaDayBoard.module.css', import.meta.url), 'utf8')
  assert.match(css, /\.board\[data-split='true'\] \{\s*display: grid;/)
  assert.match(css, /grid-template-areas:\s*'kicker links'\s*'title week';/)
})
