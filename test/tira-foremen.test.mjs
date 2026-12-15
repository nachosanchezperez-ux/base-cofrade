import test from 'node:test'
import assert from 'node:assert/strict'
import { buildForemenResponse, foremenRosterQuestion, getForemenRosterIntent, rosterSteps } from '../lib/tira-foremen.js'
import { decodeTiraSession, encodeTiraSession } from '../lib/tira-session.js'

test('interpreta la pregunta literal y su variante por jornada', () => {
  assert.deepEqual(getForemenRosterIntent('¿Cuáles son los capataces de la Semana Santa de Sevilla?'), { day: '', year: 2027, scope: 'sevilla' })
  assert.deepEqual(getForemenRosterIntent('¿Quién manda los pasos del Lunes Santo?'), { day: 'lunes-santo', year: 2027, scope: 'sevilla' })
  assert.equal(getForemenRosterIntent('Capataces del Viernes Santo de madrugada').day, 'madrugada')
  assert.equal(getForemenRosterIntent('Capataces del Viernes Santo').day, 'viernes-santo')
})

test('los filtros de ámbito, año y jornada vuelven al mismo listado', () => {
  for (const day of ['domingo-de-ramos', 'viernes-de-dolores', 'domingo-de-resurreccion', 'madrugada', '']) {
    const intent = { day, year: 2026, scope: 'provincia' }
    assert.deepEqual(getForemenRosterIntent(foremenRosterQuestion(intent)), intent)
  }
  assert.equal(getForemenRosterIntent('¿Quién es el capataz del misterio de Las Aguas en 2027?'), null)
  assert.equal(getForemenRosterIntent('Capataces de la Semana Santa de Osuna'), null)
  assert.equal(getForemenRosterIntent('¿Cuántos capataces hay en Semana Santa?'), null)
  assert.equal(getForemenRosterIntent('¿Bandas y capataces de la Semana Santa de Sevilla?'), null)
  assert.equal(buildForemenResponse({ day: '', year: 2028, scope: 'sevilla' }).kind, 'not_documented')
})

const cross = { kind: 'cross', title: 'Cruz de guía' }
const step = (slug, title) => ({ title, href: `/pasos/${slug}` })
const capital = { name: 'Hermandad de prueba', href: '/hermandades/prueba', cortejo: [cross, step('misterio', 'Misterio'), step('palio', 'Palio'), step('cristo', 'Cristo')] }
const province = { name: 'Otra hermandad', municipality: 'Osuna', cortejo: [step('paso-provincia', 'Paso provincial')] }
const days = [{ id: 'lunes-santo', name: 'Lunes Santo', date: '2027-03-22', items: [capital], provinceItems: [province] }]
const agents = new Map([['new', 'Nombre 2027'], ['old', 'Nombre anterior'], ['aux', 'Auxiliar no listado'], ['draft', 'Borrador no listado'], ['late', 'Alta posterior'], ['term', 'Mandato vigente']])
const stepIds = new Map([['misterio', 's1'], ['palio', 's2'], ['cristo', 's3']])
const row = (step_entity_id, agent_entity_id, fields) => ({ step_entity_id, agent_entity_id, status: 'published', role_name: 'Capataz', ...fields })

test('toma los pasos en el orden del programa y separa ámbito sin añadir insignias', () => {
  assert.deepEqual(rosterSteps(days, { scope: 'sevilla' }).map(({ slug }) => slug), ['misterio', 'palio', 'cristo'])
  assert.deepEqual(rosterSteps(days, { scope: 'provincia' }).map(({ municipality }) => municipality), ['Osuna'])
  assert.deepEqual(rosterSteps(days, { scope: 'sevilla', day: 'martes-santo' }), [])
})

test('periodos explícitos, referencias de 2026 y puestos confirmados no se mezclan', () => {
  const periods = [
    row('s1', 'new', { year_from: 2027 }),
    row('s1', 'new', { year_from: 2027, role_name: 'Capataz general' }),
    row('s1', 'draft', { year_from: 2027, status: 'draft' }),
    row('s1', 'aux', { year_from: 2027, role_name: 'Auxiliar de capataz' }),
    row('s2', 'old', { year_from: 2026 }),
    row('s2', 'late', { date_from: '2027-03-23', year_from: 2027 }),
    row('s2', 'old', { date_from: '2026-03-31', date_to: '2026-12-31' }),
    row('s3', 'term', { year_from: 2025, year_to: 2028 }),
  ]
  const intent = { day: 'lunes-santo', year: 2027, scope: 'sevilla' }
  const steps = rosterSteps(days, intent)
  const response = buildForemenResponse(intent, steps, periods, stepIds, agents)
  assert.match(response.answer, /2 de 3 pasos/)
  assert.deepEqual(response.items.map(({ meta }) => meta), ['Nombre 2027', 'Sin confirmar · Referencia de 2026: Nombre anterior', 'Mandato vigente'])
  assert.deepEqual(response.items.map(({ href }) => href), ['/pasos/misterio', '/pasos/palio', '/pasos/cristo'])
  assert.equal(buildForemenResponse({ ...intent, year: 2026 }, steps, periods, stepIds, agents).items[1].meta, 'Nombre anterior')
  const current = buildForemenResponse(intent, steps, [...periods, row('s2', 'old', { is_current: true })], stepIds, agents)
  assert.equal(current.items[1].meta, 'Sin confirmar · Vigente en ficha: Nombre anterior')
  assert.match(current.answer, /otro paso se indica/)
})

test('al volver al buscador pide refrescar el listado en vez de guardar una lista truncada', () => {
  const foremenRoster = { day: '', year: 2027, scope: 'sevilla' }
  const response = buildForemenResponse(foremenRoster, rosterSteps(days, foremenRoster))
  const restored = decodeTiraSession(encodeTiraSession({ messages: [{ id: '1', role: 'assistant', response }] })).messages[0].response
  assert.deepEqual(restored.foremenRoster, { ...foremenRoster, refresh: true })
  assert.equal(restored.items, undefined)
  assert.equal(restored.links[0].href, '/semana-santa-sevilla-2027')
})
