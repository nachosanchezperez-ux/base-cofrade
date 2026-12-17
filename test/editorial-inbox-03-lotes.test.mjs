// HC-EDITORIAL-INBOX-03 · Bandeja por lotes: cola de trabajos, aprobación en
// bloque solo de lo que no tiene conflictos y orden por urgencia.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { batchQueue, normalizeFilters, proposalUpcomingDate, readyToApprove, sortByUrgency } from '../lib/editorial/inbox-model.js'

const NOW = new Date('2026-12-17T16:00:00Z')
const p = (id, extra = {}) => ({ uid: id, key: id, importId: 'A', state: 'pending', hasConflict: false, hasBlockingConflict: false, kindLabel: 'Acompañamiento', mainRecord: { data: {} }, ...extra })

test('A3 · fecha próxima solo de Agenda y de hoy en adelante', () => {
  assert.equal(proposalUpcomingDate(p('1', { mainRecord: { data: { cult_date: '2026-12-20' } } }), NOW), '2026-12-20')
  assert.equal(proposalUpcomingDate(p('2', { mainRecord: { data: { event_date: '2026-12-10' } } }), NOW), '')
  assert.equal(proposalUpcomingDate(p('3', { mainRecord: { data: { premiere_date: '2027-03-01', date_from: '2027-01-01' } } }), NOW), '')
  assert.equal(proposalUpcomingDate(p('4', { mainRecord: { data: { outing_date: '2026-12-17T20:00:00+01:00' } } }), NOW), '2026-12-17')
})

test('A3 · orden por urgencia: conflictos, después fecha próxima, después el resto en su orden', () => {
  const list = [
    p('archivo1'),
    p('acto-enero', { mainRecord: { data: { event_date: '2027-01-08' } } }),
    p('conflicto', { hasConflict: true }),
    p('archivo2'),
    p('acto-diciembre', { mainRecord: { data: { cult_date: '2026-12-19' } } }),
  ]
  assert.deepEqual(sortByUrgency(list, NOW).map((entry) => entry.uid), ['conflicto', 'acto-diciembre', 'acto-enero', 'archivo1', 'archivo2'])
})

test('A3 · aprobar en bloque nunca incluye conflictos (ni avisos) ni lo ya decidido', () => {
  const list = [p('ok1'), p('aviso', { hasConflict: true }), p('bloqueo', { hasConflict: true, hasBlockingConflict: true }), p('aplazada', { state: 'postponed' }), p('ok2')]
  assert.deepEqual(readyToApprove(list).map((entry) => entry.uid), ['ok1', 'ok2'])
})

test('A3 · cola de lotes: solo lotes con pendientes, con sus cifras, los datados primero', () => {
  const proposals = [
    p('a1'), p('a2', { hasConflict: true }), p('a3', { state: 'published' }),
    p('b1', { importId: 'B', kindLabel: 'Culto', mainRecord: { data: { cult_date: '2026-12-22' } } }),
    p('c1', { importId: 'C', state: 'approved' }),
  ]
  const batches = [
    { id: 'A', label: 'Archivo', createdAt: '2026-12-08T10:00:00Z' },
    { id: 'B', label: 'Cultos', createdAt: '2026-12-01T10:00:00Z' },
    { id: 'C', label: 'Sin pendientes', createdAt: '2026-12-15T10:00:00Z' },
  ]
  const queue = batchQueue(proposals, batches, NOW)
  assert.deepEqual(queue.map((entry) => entry.id), ['B', 'A'])
  assert.deepEqual(queue[1], { id: 'A', label: 'Archivo', createdAt: '2026-12-08T10:00:00Z', origin: '', pending: 2, ready: 1, conflicts: 1, nextDate: '', kinds: [{ label: 'Acompañamiento', count: 2 }] })
  assert.equal(queue[0].nextDate, '2026-12-22')
})

test('A3 · «?vista=lista» se conserva y cualquier otro valor se ignora', () => {
  assert.equal(normalizeFilters({ vista: 'lista' }).vista, 'lista')
  assert.equal(normalizeFilters({ vista: 'otra' }).vista, '')
})

test('A3 · la acción de lote exige administrador, recalcula y no aprueba si el lote cambió', () => {
  const actions = readFileSync(new URL('../app/panel/(protected)/editorial/actions.js', import.meta.url), 'utf8')
  const body = actions.slice(actions.indexOf('export async function approveReadyInBatchAction'))
  assert.match(body, /await requirePanelAdmin\(\)/)
  assert.match(body, /readyToApprove\(inbox\.proposals\)/)
  assert.match(body, /Number\(expected\) !== keys\.length/)
  assert.match(body, /decideProposalsAction\(\{ selection: \[\{ importId, keys \}\], state: 'approved'/)
  assert.doesNotMatch(body.slice(0, body.indexOf('\n}\n')), /preparePublication|bulk_imports/)
})
