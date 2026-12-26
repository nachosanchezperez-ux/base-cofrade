// HC-VIGIA-AUTOMATION-01 · Centro de Automatizaciones: urgencia, historial, próxima ejecución y permisos.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { RUN_SELECT, nextRun, runRow, weeklyMetrics } from '../lib/panel/automations.js'
import { splitWatchDocuments } from '../lib/panel/source-watch-documents.js'
import { cronAuthorized } from '../lib/contributions/purge.js'
import { countQueries } from '../lib/source-watch/cycle.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = new Date('2026-12-26T12:00:00Z')
const doc = (id, facts, created = '2026-12-20T10:00:00Z', outcomes = facts.map(() => 'nueva')) => ({ id, status: 'review', created_at: created, source_title: `Vigía · ${id}`, vigia: { outcomes, facts } })

test('Prioridad · manda la proximidad del acto, no la fecha de la noticia', () => {
  const { open } = splitWatchDocuments([
    doc('lejana', [{ d: '2027-03-01', k: 'culto' }], '2026-12-01T10:00:00Z'),
    doc('semana', [{ d: '2027-01-01', k: 'culto' }], '2026-12-25T10:00:00Z'),
    doc('mañana', [{ d: '2026-12-27', k: 'culto' }], '2026-12-26T10:00:00Z'),
    doc('iguala', [{ d: '2027-01-08', k: 'iguala' }]),
    doc('suspendida', [{ d: '2027-02-08', k: 'culto' }], '2026-12-26T09:00:00Z', ['cancelacion']),
    doc('pasada', [{ d: '2026-12-22', k: 'culto' }], '2026-12-02T10:00:00Z'),
  ], NOW)
  assert.deepEqual(open.map((entry) => [entry.id, entry.priority]), [['mañana', 'P0'], ['suspendida', 'P0'], ['semana', 'P1'], ['iguala', 'P1'], ['lejana', 'P2'], ['pasada', 'P2']])
  assert.equal(open.at(-1).past, true)
})

test('Prioridad · una rectificación de un acto próximo es urgente; la de uno lejano, no', () => {
  const { open } = splitWatchDocuments([
    doc('lejos', [{ d: '2027-02-20', k: 'culto' }], undefined, ['rectificacion']),
    doc('cerca', [{ d: '2027-01-01', k: 'culto' }], undefined, ['rectificacion']),
  ], NOW)
  assert.deepEqual(open.map((entry) => [entry.id, entry.priority]), [['cerca', 'P0'], ['lejos', 'P1']])
})

test('Historial · se lee sin el punto de control, que pesa más que todo lo demás', () => {
  assert.doesNotMatch(RUN_SELECT, /checkpoint|, changed_fields,|changed_fields$/)
  const row = runRow({ id: '1', created_at: 'x', summary: 's', actor_label: 'a', job: 'source-watch', errors: ['e'], failed: null })
  assert.deepEqual(row, { id: '1', created_at: 'x', summary: 's', actor_label: 'a', changed_fields: { job: 'source-watch', errors: ['e'] } })
})

test('Próxima ejecución · solo existe si está programada, encendida y sin pausa', () => {
  const config = { crons: [{ path: '/api/cron/source-watch', schedule: '17 4,16 * * *' }] }
  assert.equal(nextRun({ crons: [] }, { enabled: true, paused: false, now: NOW }), null)
  assert.equal(nextRun(config, { enabled: false, paused: false, now: NOW }), null)
  assert.equal(nextRun(config, { enabled: true, paused: true, now: NOW }), null)
  assert.equal(nextRun(config, { enabled: true, paused: false, now: NOW }), '2026-12-26T16:17:00.000Z')
  assert.equal(nextRun(config, { enabled: true, paused: false, now: new Date('2026-12-26T18:00:00Z') }), '2026-12-27T04:17:00.000Z')
})

test('Métricas de la semana · solo ejecuciones reales de los últimos 7 días, sin porcentajes con poca muestra', () => {
  const run = (day, extra = {}) => ({ created_at: `2026-12-${day}T05:00:00Z`, changed_fields: { job: 'source-watch', sources: { reviewed: 16, ok: 12, unreachable: [{}, {}] }, items: { items: 30 }, documents: [{}], proposals: { duplicado: 4, rectificacion: 1, cancelacion: 0 }, ...extra } })
  const week = weeklyMetrics([run(26), run(25), run(24, { dryRun: true }), run(23, { failed: true }), run(10)], NOW)
  assert.deepEqual(week, { runs: 2, failedRuns: 1, reviewed: 32, ok: 24, unreachable: 4, items: 60, documents: 2, duplicates: 8, changes: 2, enough: false })
})

test('Seguridad · la ruta rechaza llamadas sin secreto, y la pausa es solo de administración', () => {
  assert.equal(cronAuthorized(null, 'x'.repeat(32)), false)
  assert.equal(cronAuthorized('Bearer undefined', undefined), false)
  assert.equal(cronAuthorized('Bearer otro', 'x'.repeat(32)), false)
  const route = read('app/api/cron/source-watch/route.js')
  assert.ok(route.indexOf('cronAuthorized(request') < route.indexOf('createAdminClient()'))
  assert.match(route, /cause\?\.code === 'watch-paused'/)
  const actions = read('app/panel/(protected)/datos/automatizaciones/actions.js')
  assert.match(actions.slice(actions.indexOf('setSourceWatchPaused')), /await requirePanelAdmin\(\)/)
})

test('Pendientes · las propuestas abiertas se leen aparte y completas; el límite solo afecta a las cerradas', () => {
  const page = read('app/panel/(protected)/datos/automatizaciones/page.js')
  assert.match(page, /selectAllRows\(\(\) => watchDocuments\(\)\.eq\('status', 'review'\)/)
  assert.match(page, /watchDocuments\(\)\.neq\('status', 'review'\)/)
  assert.match(read('app/panel/(protected)/datos/ingestion/estructurada/page.js'), /selectAllRows/)
})

test('Dos editores · guardar, generar lote y descartar exigen la versión leída', () => {
  const actions = read('app/panel/(protected)/datos/ingestion/estructurada/actions.js')
  const body = actions.slice(actions.indexOf('export async function saveStructuredDecisionsAction'))
  assert.equal(body.match(/updateImport\(supabase, row,/g).length, 5)
  assert.match(actions, /\.eq\('updated_at', row\.updated_at\)/)
  assert.ok(body.indexOf('Reserva la propuesta') < body.indexOf('createBulkImportAction({'))
})

test('Consumo · se cuentan las consultas a Supabase', () => {
  const counted = countQueries({ url: 'u', from() { return this.url } })
  assert.equal(counted.client.from('a'), 'u')
  counted.client.from('b')
  assert.equal(counted.count(), 2)
})
