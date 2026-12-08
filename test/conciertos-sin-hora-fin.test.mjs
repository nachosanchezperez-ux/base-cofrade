import test from 'node:test'
import assert from 'node:assert/strict'
import { isAgendaItemOver } from '../lib/agenda-clock.js'

// 6/12/2026 en Madrid = UTC+1.
const at = (time) => new Date(`2026-12-06T${time}:00+01:00`)

test('un concierto sin hora de fin termina tres horas después de empezar', () => {
  const concert = { category: 'concerts', date: '2026-12-06', startTime: '12:00' }
  assert.equal(isAgendaItemOver(concert, at('14:59')), false)
  assert.equal(isAgendaItemOver(concert, at('15:00')), true)
  assert.equal(isAgendaItemOver(concert, at('20:06')), true)
})

test('con hora de fin manda la hora de fin; otros actos sin fin siguen todo el día', () => {
  assert.equal(isAgendaItemOver({ category: 'concerts', date: '2026-12-06', startTime: '12:00', endTime: '19:00' }, at('18:00')), false)
  assert.equal(isAgendaItemOver({ category: 'processions', date: '2026-12-06', startTime: '12:00' }, at('20:06')), false)
  assert.equal(isAgendaItemOver({ category: 'concerts', date: '2026-12-06' }, at('20:06')), false)
  assert.equal(isAgendaItemOver({ category: 'concerts', date: '2026-12-06', startTime: '22:30' }, at('23:58')), false)
})
