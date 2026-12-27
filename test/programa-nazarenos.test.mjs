import test from 'node:test'
import assert from 'node:assert/strict'
import { programmeNazarenos, slimProgrammeItem } from '../lib/holy-week-programme-app.js'
import { PROGRAMME_DAYS } from '../lib/holy-week-programme.js'

const amor = { penitents_count: 358, total_nazarenos_count: 1900, acolytes_count: 31, monaguillos_count: 0, musical_accompaniment_count: 25, total_procession_count: 1956 }

test('nazarenos: total con penitentes, cortejo y punto de millar', () => {
  assert.deepEqual(programmeNazarenos({ row: amor }), {
    year: 2026, total: '1.900', totalNote: 'Incluye 358 penitentes', cortejo: '1.956', cortejoNote: '31 acólitos y 25 de acompañamiento',
  })
})

test('nazarenos: la Borriquita lleva su recuento y nunca el del Amor', () => {
  const entries = PROGRAMME_DAYS.find((day) => day.id === 'domingo-de-ramos').entries.filter((entry) => entry.slug === 'hermandad-del-amor')
  assert.deepEqual(entries.map((entry) => programmeNazarenos({ row: amor, entry }).total), ['852', '1.900'])
})

test('nazarenos: sin cifra publicada no se pinta nada', () => {
  assert.equal(programmeNazarenos({}), null)
  assert.equal(programmeNazarenos({ row: { total_nazarenos_count: null } }), null)
})

test('nazarenos: una cifra sin desglose va sola', () => {
  assert.deepEqual(programmeNazarenos({ row: { total_nazarenos_count: 974 } }), { year: 2026, total: '974', totalNote: '', cortejo: '', cortejoNote: '' })
})

test('nazarenos: no viajan en la carga ligera del resto de jornadas', () => {
  assert.equal('nazarenos' in slimProgrammeItem({ key: 'a', nazarenos: { total: '974' } }), false)
})
