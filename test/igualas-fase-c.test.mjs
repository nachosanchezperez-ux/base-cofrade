import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { crewTwoWeekCalendar, previewMonthGroups, shortCrewStepName } from '../lib/crew-directory-view.js'

test('dos semanas desde el lunes, sin días pasados ni suspendidas', () => {
  const days = crewTwoWeekCalendar([
    { date: '2026-12-01' }, { date: '2026-12-03' }, { date: '2026-12-03' },
    { date: '2026-12-12', eventStatus: 'cancelled' }, { date: '2026-12-13' },
  ], '2026-12-02')
  assert.equal(days.length, 14)
  assert.equal(days[0].date, '2026-11-30')
  assert.equal(days[13].date, '2026-12-13')
  assert.equal(days[1].count, 0) // pasado
  assert.equal(days[3].count, 2)
  assert.equal(days[12].count, 0) // suspendida
  assert.equal(days[13].count, 1)
  assert.equal(days[2].isToday, true)
})

test('nombres cortos de Paso', () => {
  assert.equal(shortCrewStepName('Paso de palio de María Santísima de la Paz'), 'Palio')
  assert.equal(shortCrewStepName('Paso de misterio de la Sagrada Presentación'), 'Misterio')
  assert.equal(shortCrewStepName('Paso del Santísimo Cristo de la Sangre'), 'Paso de Cristo')
  assert.equal(shortCrewStepName('Paso de Nuestra Señora del Pilar'), 'Paso de Virgen')
  assert.equal(shortCrewStepName('Andas procesionales de la Divina Pastora de Santa Marina'), 'Paso de Virgen')
  assert.equal(shortCrewStepName('Canastilla del Señor de la Humildad'), 'Canastilla del Señor de la Humildad')
})

test('cada mes enseña seis y un «ver más»; con filtros o abierto, todas', () => {
  const groups = [{ key: '2027-01', items: Array.from({ length: 10 }, (_, i) => i) }, { key: '2027-02', items: [1, 2, 3, 4, 5, 6, 7] }]
  const preview = previewMonthGroups(groups)
  assert.deepEqual(preview.map((group) => [group.shown.length, group.hidden]), [[6, 4], [7, 0]])
  assert.equal(previewMonthGroups(groups, { showAll: true })[0].hidden, 0)
  assert.equal(previewMonthGroups(groups, { expanded: new Set(['2027-01']) })[0].hidden, 0)
})

test('la página usa calendario, «ver más», nombres cortos y no repite la destacada', () => {
  const source = readFileSync(new URL('../components/CrewEventDirectory.js', import.meta.url), 'utf8')
  assert.match(source, /<TwoWeekCalendar/)
  assert.match(source, /filtered\.filter\(\(item\) => item\.id !== featured\.id\)/)
  assert.match(source, /shortCrewStepName\(entry\.name\)/)
  assert.match(readFileSync(new URL('../app/igualas-y-ensayos/page.js', import.meta.url), 'utf8'), /const today = madridDateKey\(\)[\s\S]*today=\{today\}/)
})
