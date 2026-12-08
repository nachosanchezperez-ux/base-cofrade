// HC-INGEST-01A · Garantías de coste 0 €: el modo estructurado no llama a
// ninguna API de IA, no publica solo y desemboca en el importador gobernado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const STRUCTURED_FILES = [
  'lib/ingest/structured/contract.js',
  'lib/ingest/structured/plan.js',
  'lib/ingest/structured/certify.js',
  'lib/panel/structured-ingestion.js',
  'app/panel/(protected)/datos/ingestion/estructurada/actions.js',
  'app/panel/(protected)/datos/ingestion/estructurada/page.js',
  'app/panel/(protected)/datos/ingestion/estructurada/StructuredStart.js',
  'app/panel/(protected)/datos/ingestion/estructurada/[id]/page.js',
  'app/panel/(protected)/datos/ingestion/estructurada/[id]/StructuredReview.js',
]

test('ningún archivo del modo estructurado usa OPENAI_API_KEY, fetch ni el motor de extracción', () => {
  for (const file of STRUCTURED_FILES) {
    const source = read(file).replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    assert.doesNotMatch(source, /OPENAI_API_KEY|api\.openai\.com|extractSourceAnalysis|INGESTION_OPENAI_MODEL/, `${file} no debe usar la IA de pago`)
    assert.doesNotMatch(source, /\bfetch\s*\(/, `${file} no debe hacer peticiones externas`)
    assert.doesNotMatch(source, /fetchSourceDocument/, `${file} no descarga Fuentes`)
  }
})

test('el servidor reutiliza la resolución, el certificador, el alta rápida y el importador gobernado', () => {
  const server = read('lib/panel/structured-ingestion.js')
  const plan = read('lib/ingest/structured/plan.js')
  const certify = read('lib/ingest/structured/certify.js')
  const actions = read('app/panel/(protected)/datos/ingestion/estructurada/actions.js')
  assert.match(server, /attachResolutionSuggestions/)
  assert.match(certify, /runCertifier/)
  assert.match(plan, /quickOutingPayload/)
  assert.match(plan, /quickCultPayloads/)
  assert.match(actions, /createBulkImportAction/)
  assert.match(actions, /appendBulkImportItemsAction/)
  assert.match(actions, /finalizeBulkImportAction/)
  assert.match(actions, /publication_mode: 'draft'/)
  assert.match(actions, /no_ai: true/)
  assert.doesNotMatch(actions, /applyBulkImportChunkAction/, 'generar el lote no lo aplica: la aplicación sigue siendo un paso expreso en Importar')
  assert.match(actions, /model_name: STRUCTURED_MODEL_NAME/)
  assert.match(actions, /target_entity_id: null/)
})

test('no hay tablas, migraciones ni sistemas de ingestión nuevos', () => {
  const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url))
  assert.ok(!migrations.some((name) => /structured|ingesta|ingest/i.test(name)), 'sin migraciones nuevas')
  const plan = read('lib/ingest/structured/plan.js')
  const tables = [...plan.matchAll(/table: '([a-z_]+)', operation/g)].map((match) => match[1])
  const config = read('lib/panel/bulk-import-config.js')
  for (const table of new Set(tables)) assert.match(config, new RegExp(`'${table}'`), `${table} debe ser importable por el importador existente`)
})

test('las incorporaciones estructuradas no se mezclan con la revisión de la ingestión asistida', () => {
  const list = read('app/panel/(protected)/datos/ingestion/page.js')
  const detail = read('app/panel/(protected)/datos/ingestion/[id]/page.js')
  assert.match(list, /startsWith\('estructurado:'\)/)
  assert.match(detail, /analysis\?\.mode === 'structured'/)
})

test('la revisión es móvil primero: barra de acciones fija y una columna', () => {
  const css = read('app/panel/(protected)/datos/ingestion/estructurada/structured.module.css')
  assert.match(css, /\.stickyBar\s*\{[^}]*position: sticky/)
  assert.match(css, /@media \(min-width: 760px\)/)
  const review = read('app/panel/(protected)/datos/ingestion/estructurada/[id]/StructuredReview.js')
  assert.match(review, /type="checkbox"/)
  assert.match(review, /Generar lote/)
})
