import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProvincialViaCrucis } from '../lib/via-crucis-province.js'

const today = '2026-12-18'
const province = { province: 'Sevilla', scope: 'province', eventStatus: 'announced' }
const council = {
  ...province, title: 'Vía Crucis del Consejo de Hermandades de Dos Hermanas',
  municipality: 'Dos Hermanas', date: '2027-02-13', confirmation: 'confirmed', datePrecision: 'day',
  brotherhoodHref: '/hermandades/amargura-dos-hermanas',
}
const cult = {
  ...province, title: 'Vía Crucis Penitencial', devotionType: 'Culto',
  municipality: 'La Puebla de Cazalla', date: '2027-02-12', timeText: '20:30',
  brotherhoodHref: '/hermandades/jesus-nazareno-la-puebla-de-cazalla',
}
test('conserva cultos provinciales y salidas de consejo, sin inventar horas ni recorrido', () => {
  const rows = buildProvincialViaCrucis({ today, extraordinary: [council], devotions: [cult] })
  assert.deepEqual(rows.map(({ municipality, classification, confirmed, time, route }) =>
    [municipality, classification, confirmed, time, route]),
  [['La Puebla de Cazalla', 'Hermandad', true, '20:30', ''], ['Dos Hermanas', 'Consejo', true, '', '']])
})
test('distingue referencias y no incluye capital, otra provincia, actos vencidos, suspendidos o ajenos', () => {
  const ordinary = { ...province, title: 'Vía Crucis de Humildad y Paciencia', date: '2027-03-22',
    confirmation: 'pending', datePrecision: 'day', municipality: 'Osuna', departureTime: '20:00' }
  const rows = buildProvincialViaCrucis({ today, ordinary: [ordinary], devotions: [
    { ...cult, municipality: 'Sevilla', scope: 'capital' },
    { ...cult, province: 'Cádiz' },
    { ...cult, date: '2026-12-17' },
    { ...cult, eventStatus: 'suspended' },
    { ...cult, title: 'Concierto en el Vía Crucis' },
  ] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].confirmed, false)
  assert.equal(rows[0].time, '')
})
test('deduplica coincidencias estrictas y prefiere la propia convocatoria fechada', () => {
  const duplicate = { ...council, confirmation: 'pending' }
  assert.equal(buildProvincialViaCrucis({ today, extraordinary: [duplicate, council] }).length, 1)
  assert.equal(buildProvincialViaCrucis({ today, extraordinary: [duplicate, council] })[0].confirmed, true)
})
