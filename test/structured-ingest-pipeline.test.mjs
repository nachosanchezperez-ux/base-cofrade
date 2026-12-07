// HC-INGEST-01A · Circuito completo sin red: contrato → resolución de entidades
// (attachResolutionSuggestions real) → duplicados → certificador → lote gobernado.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('../scripts/structured-ingest/next-alias-hooks.mjs', import.meta.url)

const { createFakeSupabase } = await import('../scripts/structured-ingest/fake-supabase.mjs')
const { parseStructuredIngest } = await import('../lib/ingest/structured/contract.js')
const { resolveStructuredReferences, computeStructuredReview } = await import('../lib/panel/structured-ingestion.js')
const { validateBulkImportRecord, findBulkImportTargetCollisions } = await import('../lib/panel/bulk-import-config.js')

const { B, S, BAND, EXISTING_EVENT, DOCUMENT, database } = await import('./fixtures/hc-ingest-01a/offline-db.mjs')

async function review(decisions = {}) {
  const client = createFakeSupabase(database())
  const parsed = parseStructuredIngest(DOCUMENT)
  assert.equal(parsed.ok, true)
  const resolutions = await resolveStructuredReferences(client, parsed.records)
  const analysis = { document: parsed.document, records: parsed.records, resolutions }
  const result = await computeStructuredReview(client, analysis, decisions, { now: new Date('2026-12-07T12:00:00Z') })
  return { client, parsed, resolutions, result }
}

test('resuelve por nombre popular, por contexto de la Hermandad y por localidad', async () => {
  const { result } = await review()
  const [misterio, palio, silencio, music, cult, montemayor] = result.preview.items
  assert.equal(misterio.ids.brotherhood, B.humildad, 'nombre popular «Humildad y Pilar»')
  assert.deepEqual(misterio.ids.steps, [S.misterio])
  assert.deepEqual(palio.ids.steps, [S.palio], '«Paso de palio» dentro de su Hermandad')
  assert.equal(silencio.ids.brotherhood, null, 'El Silencio de Sevilla no es el de La Línea')
  assert.equal(silencio.status, 'blocked')
  assert.equal(music.ids.brotherhood, B.trinidadUtrera, '«Trinidad» de Utrera, decidida por su localidad')
  assert.equal(music.ids.band, BAND.gerena)
  assert.equal(cult.ids.brotherhood, B.trinidad)
  assert.equal(montemayor.ids.brotherhood, B.montemayor, '«Montemayor» entre las Hermandades de Sevilla')
  assert.equal(montemayor.status, 'ready')
})

test('detecta lo que ya existe y no lo incluye por defecto', async () => {
  const { result } = await review()
  const [misterio, palio] = result.preview.items
  assert.equal(misterio.status, 'duplicate')
  assert.equal(misterio.included, false)
  assert.match(misterio.duplicates[0].editorPath, new RegExp(`/panel/igualas-y-ensayos/${EXISTING_EVENT}`))
  assert.equal(palio.status, 'ready', 'la igualá del palio es otro día: no choca con la del misterio')
  assert.equal(palio.included, true)
})

test('genera un lote gobernado válido, en borrador y sin colisiones', async () => {
  const { result } = await review()
  const { records } = result.built
  assert.ok(records.length > 0)
  for (const record of records) {
    const { errors } = validateBulkImportRecord(record)
    assert.deepEqual(errors, [], `${record.table}: ${errors.join(' ')}`)
    if ('status' in record.data) assert.equal(record.data.status, 'draft', `${record.table} debe quedar en borrador`)
  }
  assert.deepEqual(findBulkImportTargetCollisions(records), [])
  const tables = records.map((record) => record.table)
  assert.equal(tables.filter((table) => table === 'sources').length, 1, 'una sola Fuente para el documento')
  assert.ok(tables.includes('music_accompaniment_periods'))
  assert.ok(tables.includes('cult_occurrences'))
  assert.ok(tables.includes('crew_event_steps'))
  const period = records.find((record) => record.table === 'music_accompaniment_periods').data
  assert.equal(period.is_current, false, '2027 aún no es la temporada vigente')
  assert.equal(period.year_from, 2027)
  assert.ok(records.filter((record) => record.table === 'source_links').every((record) => record.refs.source_id.match.url))
})

test('el certificador editorial revisa lo propuesto como si ya estuviera publicado', async () => {
  const { result } = await review()
  assert.equal(result.certification.error, undefined)
  const total = Object.values(result.certification.summary).reduce((sum, value) => sum + value, 0)
  assert.ok(total >= 1, 'debe encontrar al menos la igualá sin capataz')
  const checks = Object.values(result.certification.byIndex).flat().map((issue) => issue.check)
  assert.ok(checks.every((check) => typeof check === 'string'))
})

test('las decisiones del editor mandan: incluir un duplicado o desvincular una entidad', async () => {
  const { result } = await review({ include: { 0: true, 1: false } })
  assert.equal(result.preview.items[0].included, true)
  assert.equal(result.preview.items[1].included, false)
})

test('solo lee: el circuito no escribe nada en la base', async () => {
  const { client } = await review()
  assert.ok(client.calls.length > 0)
  // El cliente de prueba lanza ante insert/update/upsert/delete: si se hubiera
  // intentado escribir, review() habría fallado.
})
