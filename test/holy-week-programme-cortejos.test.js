import test from 'node:test'
import assert from 'node:assert/strict'
import { pickYearOuting, programmeDay, programmeCountLabel, programmeOrderSources, PROGRAMME_SOURCES } from '../lib/holy-week-programme.js'
import { programmeSchedule } from '../lib/holy-week-programme-app.js'

test('Domingo de Ramos: Amor and Borriquita never share an outing', () => {
  const day = programmeDay('domingo-de-ramos')
  const first = day.entries[0]
  const last = day.entries.at(-1)
  const id = 'amor'
  const rows = [
    { brotherhood_entity_id: id, title: 'El Amor · Estación de Penitencia 2026', outing_date: '2026-03-29', departure_time: '20:15:00', return_time: '00:56:00' },
    { brotherhood_entity_id: id, title: 'La Borriquita · Estación de Penitencia 2026', outing_date: '2026-03-29', departure_time: '14:15:00', return_time: '18:30:00' },
    { brotherhood_entity_id: id, title: 'Estación de penitencia del Amor · Domingo de Ramos 2027', outing_date: '2027-03-21' },
    { brotherhood_entity_id: id, title: 'Estación de penitencia de la Borriquita · Domingo de Ramos 2027', outing_date: '2027-03-21' },
  ]
  const schedule = entry => programmeSchedule({ current: pickYearOuting(rows,id,2027,entry), reference: pickYearOuting(rows,id,2026,entry) })
  assert.equal(schedule(first).departure, '14:15')
  assert.equal(schedule(last).departure, '20:15')
  assert.equal(pickYearOuting([rows[0]],id,2026,first), null)
  assert.equal(pickYearOuting([rows[1]],id,2026,last), null)
  assert.equal(programmeCountLabel(day.entries), '8 hermandades · 9 cortejos')
})

test('Sources correspond to the selected day and reference year', () => {
  for (const [day,source] of [
    ['domingo-de-ramos',PROGRAMME_SOURCES.consejoRamos2027],
    ['lunes-santo',PROGRAMME_SOURCES.consejoLunes2027],
    ['martes-santo',PROGRAMME_SOURCES.consejoNomina2026],
    ['madrugada',PROGRAMME_SOURCES.consejoOrden2027],
    ['viernes-de-dolores',PROGRAMME_SOURCES.consejoPrevias2026],
  ]) assert.deepEqual(programmeOrderSources(programmeDay(day)), [source])
})
