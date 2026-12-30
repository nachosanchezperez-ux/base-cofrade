import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { agendaItemOnDay, explorerDays } from '../lib/agenda-board-days.js'

test('los días del tablero salen del día de periodo o de la fecha del acto (HC-AGENDA-DIA-06)', () => {
  const items = [
    { key: 'a', date: '2027-01-02', temporalDate: '2027-01-02' },
    { key: 'b', date: '2026-12-28', endDate: '2027-01-03' },
    { key: 'c', date: '2027-01-05' },
  ]
  assert.deepEqual(explorerDays(items, { from: '2026-12-30' }), ['2026-12-30', '2027-01-02', '2027-01-05'])
  assert.equal(agendaItemOnDay(items[1], '2027-01-02'), true)
  assert.equal(agendaItemOnDay(items[2], '2027-01-02'), false)
})

test('las funciones de días no viven en un componente de cliente', () => {
  assert.doesNotMatch(readFileSync(new URL('../lib/agenda-board-days.js', import.meta.url), 'utf8'), /'use client'/)
  for (const file of ['components/AgendaTemporalEventList.js', 'components/ContextAgendaSection.js']) {
    assert.match(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /import \{ explorerDays \} from '@\/lib\/agenda-board-days'/)
  }
})
