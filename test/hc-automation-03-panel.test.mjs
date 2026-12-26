import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildOperationalItems } from '../lib/panel/operational-summary.js'
import { memoryWatchStore, runSourceWatch } from '../lib/source-watch/cycle.js'
import { createFetcher } from '../lib/source-watch/run.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const NOW = new Date('2026-12-17T08:00:00Z')

test('A3 · resumen operativo: solo pendientes reales, cada uno con su enlace', () => {
  assert.deepEqual(buildOperationalItems({ now: NOW }), [])
  const items = buildOperationalItems({
    contributions: 2, oldestContribution: '2026-12-08T08:00:00Z',
    vigiaDocs: 3, otherDocs: 8, oldestOtherDoc: '2026-09-21T10:00:00Z',
    runs: [{ id: 1, created_at: '2026-12-17T05:17:00Z', summary: 'Vigía', changed_fields: { job: 'source-watch', failed: true, errors: ['522 de Supabase'] } }],
    now: NOW,
  })
  assert.deepEqual(items.map((item) => item.key), ['aportaciones', 'vigia', 'ingesta', 'auto-source-watch'])
  assert.equal(items[0].tone, 'alerta')
  assert.match(items[0].note, /hace 9 días/)
  assert.equal(items[1].href, '/panel/datos/automatizaciones#propuestas-vigia')
  assert.match(items[2].note, /hace 86 días/)
  assert.equal(items[3].label, 'Vigía de fuentes: falló')
  assert.equal(items[3].note, '522 de Supabase')
  // Una ejecución correcta no es un pendiente.
  assert.deepEqual(buildOperationalItems({ runs: [{ id: 2, created_at: '2026-12-17T05:17:00Z', changed_fields: { job: 'source-watch', errors: [] } }], now: NOW }), [])
})

test('A3 · lanzado desde el Panel: propuestas y línea del historial a nombre de quien lo lanza', async () => {
  const links = [{ url: 'https://hermandad.example/', entity_id: 'e1', entities: { name: 'Hermandad de Prueba', entity_type: 'brotherhood', status: 'published' } }]
  const client = { from() { const chain = { select: () => chain, eq: () => chain, in: () => chain, order: () => chain, range: async () => ({ data: links, error: null }) }; return chain } }
  const wp = [{ id: 1, link: 'https://hermandad.example/a', date_gmt: '2026-12-12T10:00:00', title: { rendered: 'Igualá de costaleros' }, content: { rendered: 'El viernes 9 de enero a las 21:00 horas.' } }]
  const fetchImpl = async (target) => {
    const body = target.endsWith('/robots.txt') ? 'User-agent: *' : target.includes('/wp-json/') ? JSON.stringify(wp) : ''
    return { ok: Boolean(body), status: body ? 200 : 404, url: target, headers: { get: () => (target.includes('/wp-json/') ? 'application/json' : 'text/plain') }, text: async () => body }
  }
  const engine = { resolveStructuredReferences: async () => ({}), computeStructuredReview: async (_c, analysis) => ({ preview: { items: analysis.records.map((_r, index) => ({ index, status: 'ready', duplicates: [] })) } }) }
  const store = memoryWatchStore()
  const summary = await runSourceWatch({ client, store, engine, contract: 'hilo-cofrade/ingesta/v1', modelName: 'estructurado:hilo-cofrade/ingesta/v1', today: '2026-12-16', dryRun: false, fetcher: createFetcher({ fetchImpl }), actor: { label: 'Nacho · Vigía de fuentes (manual)', userId: 'u-1' }, trigger: 'panel' })
  assert.equal(summary.trigger, 'panel')
  assert.equal(store.state.documents[0].created_by, 'u-1')
  assert.ok(store.state.audit.every((row) => row.actor_user_id === 'u-1' && row.actor_label === 'Nacho · Vigía de fuentes (manual)'))
  // Una vuelta lanzada a mano cuenta como punto de control para la siguiente (también la del cron).
  const again = await runSourceWatch({ client, store, engine, contract: 'hilo-cofrade/ingesta/v1', modelName: 'estructurado:hilo-cofrade/ingesta/v1', today: '2026-12-16', dryRun: false, fetcher: createFetcher({ fetchImpl }) })
  assert.equal(again.documents.length, 0)
  assert.equal(again.items.sourcesUnchanged, 1)
})

test('A3 · la acción del Panel: solo administración, confirmación para escribir y sin secretos', () => {
  const action = read('app/panel/(protected)/datos/automatizaciones/actions.js')
  assert.match(action, /'use server'/)
  assert.match(action, /requirePanelAdmin\(\)/)
  assert.match(action, /formData\.get\('confirm'\) !== 'si'/)
  assert.match(action, /dryRun: mode !== 'real'/)
  assert.match(action, /createClient\(\)/)
  assert.doesNotMatch(action, /createAdminClient|SERVICE_ROLE|CRON_SECRET|bulk_imports/)
  const page = read('app/panel/(protected)/datos/automatizaciones/page.js')
  assert.match(page, /user\.role === 'admin' \? <section/)
  assert.match(page, /maxDuration = 60/)
  const home = read('app/panel/(protected)/page.js')
  assert.match(home, /getOperationalSummary\(supabase\)\.catch\(\(\) => null\)/)
  const vercel = JSON.parse(read('vercel.json'))
  assert.ok(!(vercel.crons || []).some((cron) => cron.path.includes('source-watch')), 'El cron sigue sin programar')
})
