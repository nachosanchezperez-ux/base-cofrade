// HC-EDITORIAL-INBOX-01 · Garantías de la Bandeja editorial: permisos de
// administrador, sin tablas ni migraciones nuevas, sin IA ni llamadas externas,
// reutilización del importador, el certificador y la ingesta, y contador.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const FILES = [
  'lib/editorial/inbox-model.js',
  'lib/editorial/inbox-data.js',
  'lib/editorial/inbox-labels.js',
  'app/panel/(protected)/editorial/actions.js',
  'app/panel/(protected)/editorial/page.js',
  'app/panel/(protected)/editorial/EditorialInbox.js',
]

test('sin IA de pago ni llamadas externas', () => {
  for (const file of FILES) {
    const source = read(file)
    assert.doesNotMatch(source, /OPENAI_API_KEY|extractSourceAnalysis|lib\/openai/, file)
    assert.doesNotMatch(source, /\bfetch\(/, file)
  }
})

test('sin tablas ni migraciones nuevas: decisiones en bulk_imports.metadata e historial en audit_log', () => {
  const migrations = readdirSync(new URL('../supabase/migrations/', import.meta.url))
  assert.equal(migrations.some((name) => /editorial_inbox|bandeja/i.test(name)), false)
  for (const file of FILES) assert.doesNotMatch(read(file), /create table|alter table/i, file)
  const data = read('lib/editorial/inbox-data.js')
  assert.match(data, /from\('bulk_imports'\)/)
  assert.match(data, /from\('bulk_import_items'\)/)
  assert.match(data, /object_type: AUDIT_OBJECT_TYPE/)
  assert.doesNotMatch(data, /from\('editorial_/, 'no hay tablas propias de la Bandeja')
})

test('reutiliza el preflight del importador, el certificador editorial y la propagación', () => {
  const data = read('lib/editorial/inbox-data.js')
  assert.match(data, /preflightBulkImportBatch/)
  assert.match(data, /certifyStructuredPlan/)
  assert.match(data, /loadCertifierBaseSnapshotForIds/)
  assert.match(data, /revalidationPlan/)
  const actions = read('app/panel/(protected)/editorial/actions.js')
  for (const action of ['createBulkImportAction', 'appendBulkImportItemsAction', 'finalizeBulkImportAction']) assert.match(actions, new RegExp(action))
  assert.doesNotMatch(actions, /applyBulkImportChunkAction|applyBulkImportRecord/, 'la Bandeja no aplica lotes')
})

test('decidir, editar, preparar y cerrar exigen perfil administrador; simular solo lee', () => {
  const actions = read('app/panel/(protected)/editorial/actions.js')
  for (const name of ['decideProposalsAction', 'editProposalAction', 'preparePublicationAction', 'closeBatchAction']) {
    const body = actions.split(`export async function ${name}`)[1].split('export async function')[0]
    assert.match(body, /requirePanelAdmin\(\)/, name)
  }
  const simulate = actions.split('export async function simulatePublicationAction')[1].split('export async function')[0]
  assert.match(simulate, /requirePanelEditor\(\)/)
  assert.doesNotMatch(simulate, /insert\(|update\(|createBulkImportAction/)
})

test('el importador no aplica entero un lote que se está decidiendo en la Bandeja', () => {
  // HC-EDITORIAL-INBOX-02: la guardia vive en el modelo puro (isUnderEditorialReview).
  const importer = read('app/panel/(protected)/datos/importar/actions.js')
  const model = read('lib/editorial/inbox-model.js')
  assert.match(importer, /isUnderEditorialReview\(batch\)/)
  assert.match(importer, /EDITORIAL_REVIEW/)
  assert.match(model, /export function isUnderEditorialReview/)
  assert.match(model, /metadata\.editorial_origin_import_id\) return false/, 'el lote de publicación sí se aplica')
})

test('contador de pendientes en el Panel y acceso en la navegación', () => {
  assert.match(read('lib/panel/navigation.js'), /href: '\/panel\/editorial'/)
  const layout = read('app/panel/(protected)/layout.js')
  assert.match(layout, /getEditorialPendingCount/)
  assert.match(layout, /badges=/)
  assert.match(read('components/panel/PanelNav.js'), /navBadge/)
  assert.match(read('app/panel/(protected)/page.js'), /editorialInboxCard/)
  const counter = read('lib/editorial/inbox-data.js').split('export async function getEditorialPendingCount')[1].split('\nexport ')[0]
  assert.match(counter, /metadata->editorial->summary/, 'el contador lee solo el resumen guardado')
  assert.doesNotMatch(counter, /record/, 'el contador no lee los registros')
})
