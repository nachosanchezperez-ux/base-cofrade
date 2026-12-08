import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  crewScheduleChange,
  normalizeQuickEvent,
  planAgentChanges,
  quickEventChanges,
  scheduleOutcome,
} from '../lib/crew-quick-edit.js'
import { crewEventStatusLabel } from '../lib/crew-events.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const current = {
  event_status: 'announced', event_date: '2027-01-12', start_time: '20:30:00', end_time: null, time_text: 'A partir de las 20:30',
  location_text: 'Casa hermandad', municipality_id: null, requirements: null, public_notes: null, schedule_change: { revision: 0 },
}
const form = (patch = {}) => ({ ...current, start_time: '20:30', ...patch })

test('solo se guardan los campos que cambian', () => {
  assert.deepEqual(quickEventChanges(current, normalizeQuickEvent(form(), current)), {})
  assert.deepEqual(quickEventChanges(current, normalizeQuickEvent(form({ start_time: '21:00', location_text: '  Almacén  ' }), current)), { start_time: '21:00', location_text: 'Almacén' })
  assert.deepEqual(quickEventChanges(current, normalizeQuickEvent(form({ time_text: '' }), current)), { time_text: null })
})

test('valida fecha, horas, estado y localidad', () => {
  assert.throws(() => normalizeQuickEvent(form({ event_date: '2027-13-40' }), current), /fecha/)
  assert.throws(() => normalizeQuickEvent(form({ start_time: '25:00' }), current), /hora inicial/)
  assert.throws(() => normalizeQuickEvent(form({ start_time: '21:00', end_time: '20:00' }), current), /anterior/)
  assert.throws(() => normalizeQuickEvent(form({ event_status: 'rescheduled' }), current), /Estado/)
  assert.equal(normalizeQuickEvent(form({ event_status: 'rescheduled' }), { ...current, event_status: 'rescheduled' }).event_status, 'rescheduled')
  assert.throws(() => normalizeQuickEvent(form({ municipality_id: 'sevilla' }), current), /Localidad/)
})

test('cambiar la fecha deja «Nueva fecha» y pide motivo y fuente, como la base de datos', () => {
  const changes = { event_date: '2027-01-19' }
  assert.deepEqual(scheduleOutcome(current, changes), { status: 'rescheduled', needsSource: true, dateChanged: true })
  assert.throws(() => crewScheduleChange(current, changes, { reason: 'Comunicado' }), /enlace/)
  assert.throws(() => crewScheduleChange(current, changes, { reason: 'Comunicado', sourceUrl: 'instagram.com/x' }), /enlace/)
  const ok = crewScheduleChange(current, changes, { reason: 'Comunicado', sourceUrl: 'https://instagram.com/p/x' })
  assert.equal(ok.payload.event_status, 'rescheduled')
  assert.deepEqual(ok.payload.schedule_change, { revision: 0, reason: 'Comunicado', sourceUrl: 'https://instagram.com/p/x' })
})

test('aplazar, suspender o cancelar pide fuente; cambiar la hora o celebrarla, no', () => {
  for (const status of ['postponed', 'suspended', 'cancelled']) assert.equal(scheduleOutcome(current, { event_status: status }).needsSource, true)
  assert.equal(scheduleOutcome(current, { start_time: '21:00' }).needsSource, false)
  assert.equal(scheduleOutcome(current, { event_status: 'held' }).needsSource, false)
  assert.deepEqual(crewScheduleChange(current, { location_text: 'Almacén' }).payload, {})
  // Volver a convocar una cita suspendida no exige fuente.
  assert.equal(scheduleOutcome({ ...current, event_status: 'suspended' }, { event_status: 'announced' }).needsSource, false)
})

test('capataces: el primero es el principal; los retirados se archivan, no se borran', () => {
  const links = [
    { id: 'l1', agent_entity_id: A, role_name: 'Capataz', is_primary: true, sort_order: 0, status: 'published' },
    { id: 'l2', agent_entity_id: B, role_name: 'Auxiliar', is_primary: false, sort_order: 1, status: 'published' },
  ]
  assert.deepEqual(planAgentChanges(links, [{ agentId: A, role: 'Capataz' }, { agentId: B, role: 'Auxiliar' }]), { insert: [], update: [], archive: [] })
  assert.deepEqual(planAgentChanges(links, [{ agentId: C, role: '' }, { agentId: A, role: 'Capataz' }, { agentId: C }]), {
    insert: [{ agent_entity_id: C, role_name: 'Capataz', is_primary: true, sort_order: 0 }],
    update: [{ id: 'l1', role_name: 'Capataz', is_primary: false, sort_order: 1, status: 'published' }],
    archive: ['l2'],
  })
  assert.deepEqual(planAgentChanges(links, [{ agentId: 'no-uuid' }]).archive, ['l1', 'l2'])
})

test('una igualá suspendida ya no se ve como «Convocada»', () => {
  assert.equal(crewEventStatusLabel('suspended'), 'Suspendida')
  assert.equal(crewEventStatusLabel('rescheduled'), 'Nueva fecha')
  assert.match(read('lib/supabase/crew-events.js'), /const isCancelled = \['cancelled', 'suspended'\]\.includes\(event\.event_status\)/)
  assert.match(read('components/CrewEventDirectory.module.css'), /\.status\[data-status="suspended"\]/)
})

test('acción de edición rápida: sin redirecciones, solo editores, versión, fuente, auditoría y caché', () => {
  const actions = read('app/panel/(protected)/igualas-y-ensayos/quick-actions.js')
  assert.match(actions, /^'use server'/)
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
  assert.match(actions, /const auth = await panelEditor\(\)\n  if \(auth\.error\) return auth/)
  assert.match(actions, /\.eq\('updated_at', event\.updated_at\)/)
  assert.match(actions, /crewScheduleChange\(event, changes/)
  assert.match(actions, /status: 'archived'/)
  assert.doesNotMatch(actions, /\.delete\(\)/)
  assert.match(actions, /source: 'front_quick_edit'/)
  // HC-PUBLISH-AUTO-01: la invalidación de igualás pasa por la matriz de propagación.
  assert.match(actions, /revalidatePublication\(\['iguala'\]\)/)
  assert.match(actions, /revalidateTag\('public-brotherhood-detail'/)
  assert.match(actions, /revalidateAgendaPhotos\(\)/)
})

test('el Panel completo admite «Suspendida», pide motivo y fuente y refresca el calendario', () => {
  const actions = read('app/panel/(protected)/igualas-y-ensayos/actions.js')
  assert.match(actions, /EVENT_STATUSES = new Set\(\['announced', 'rescheduled', 'postponed', 'suspended', 'cancelled', 'held'\]\)/)
  assert.match(actions, /crewScheduleChange\(current\.event, scheduleChanges/)
  // HC-PUBLISH-AUTO-01: la invalidación de igualás pasa por la matriz de propagación.
  assert.match(actions, /revalidatePublication\(\['iguala'\]\)/)
  const page = read('app/panel/(protected)/igualas-y-ensayos/[id]/page.js')
  assert.match(page, /<option value="suspended">Suspendida<\/option>/)
  assert.match(page, /name="schedule_reason"/)
  assert.match(page, /name="schedule_source"/)
})
