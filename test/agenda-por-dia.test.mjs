import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { agendaJointPart, agendaJointSummary, agendaJointTitle, groupAgendaDays } from '../lib/agenda-day-groups.js'

const item = (key, date, title, extra = {}) => ({ key, date, title, category: 'devotions', categoryLabel: 'Besamanos', municipality: 'Estepa', place: 'Iglesia de la Asunción', organizer: `Hermandad ${key}`, ...extra })

test('la Agenda se agrupa por día y junta los actos conjuntos en una tarjeta', () => {
  const items = [
    item('a', '2026-12-04', 'Besamanos a Nuestro Padre Jesús de la Sentencia', { municipality: 'Sevilla' }),
    item('b', '2026-12-05', 'Besamanos Magno de Estepa · Nuestra Señora de los Remedios'),
    item('c', '2026-12-05', 'Besamanos Magno de Estepa · la Inmaculada Concepción'),
    item('d', '2026-12-05', 'Besamanos a Nuestra Señora del Carmen', { municipality: 'Sevilla' }),
    item('e', '2026-12-05', 'Besamanos Magno de Estepa · María Santísima de la Paz'),
    item('f', '2026-12-05', 'Misa · Hermandad', { category: 'cults' }),
  ]
  const days = groupAgendaDays(items)
  assert.deepEqual(days.map((day) => [day.date, day.count]), [['2026-12-04', 1], ['2026-12-05', 5]])
  assert.equal(days[0].label, 'Viernes, 4 de diciembre')
  const entries = days[1].entries
  assert.deepEqual(entries.map((entry) => entry.kind), ['joint', 'item', 'item'])
  assert.equal(entries[0].title, 'Besamanos Magno de Estepa')
  assert.deepEqual(entries[0].items.map((entry) => entry.key), ['b', 'c', 'e'])
  // Con menos de tres no se agrupan.
  assert.ok(groupAgendaDays(items.slice(0, 3))[1].entries.every((entry) => entry.kind === 'item'))
})

test('título y resumen del acto conjunto', () => {
  assert.equal(agendaJointTitle('Besamanos Magno de Estepa · la Inmaculada'), 'Besamanos Magno de Estepa')
  assert.equal(agendaJointTitle('Besamanos a la Virgen'), '')
  assert.equal(agendaJointPart('Besamanos Magno de Estepa · la Inmaculada'), 'la Inmaculada')
  const summary = agendaJointSummary([item('b', '2026-12-05', 'x', { endDate: '2026-12-06' }), item('c', '2026-12-05', 'y')])
  assert.equal(summary.municipality, 'Estepa')
  assert.equal(summary.place, 'Iglesia de la Asunción')
  assert.equal(summary.endDate, '2026-12-06')
  assert.equal(summary.organizerCount, 2)
})

test('la Agenda pinta cabeceras de día y abre la ficha al llegar por enlace', () => {
  const source = readFileSync(new URL('../components/AgendaCofradeDirectoryV4.js', import.meta.url), 'utf8')
  assert.match(source, /groupAgendaDays\(group\.visibleItems\)/)
  // HC-AGENDA-DIA-07: cada día de «Próximos» es un tablero con anclas; el enlace abre la ficha.
  assert.match(source, /anchors\n\s+\/>/)
  assert.match(source, /setDetailItem\(visibleDate \? withAgendaTemporalDay\(item, visibleDate\) : item\)/)
})
