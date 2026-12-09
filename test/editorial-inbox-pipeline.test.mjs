// HC-EDITORIAL-INBOX-01 · Circuito completo sin red y en dry-run: lotes del
// importador → propuestas con dato anterior, nuevo, fuente y fichas afectadas →
// decisiones → simulación del lote de publicación con el preflight real.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

register('../scripts/structured-ingest/next-alias-hooks.mjs', import.meta.url)

const { createFakeSupabase } = await import('../scripts/structured-ingest/fake-supabase.mjs')
const { buildEditorialInbox, simulatePublication, validateEditedRecord } = await import('../lib/editorial/inbox-data.js')
const { applyDecisions, applyEdit, editorialMetaOf, withEditorialMeta } = await import('../lib/editorial/inbox-model.js')
const { IDS, SOURCE_URL, database } = await import('./fixtures/hc-editorial-inbox-01/synthetic.mjs')

const now = new Date('2026-12-09T21:00:00Z')

function readOnlyClient(db) {
  const writes = []
  const fake = createFakeSupabase(db)
  return {
    writes,
    from(table) {
      const query = fake.from(table)
      for (const method of ['insert', 'update', 'upsert', 'delete']) {
        query[method] = () => { writes.push(`${method}:${table}`); throw new Error('solo lectura') }
      }
      return query
    },
  }
}

test('la Bandeja muestra dato anterior, nuevo, fuente, fichas afectadas, Hermandad y municipio', async () => {
  const client = readOnlyClient(database())
  const inbox = await buildEditorialInbox(client, { now })
  assert.equal(client.writes.length, 0, 'leer la Bandeja no escribe nada')
  assert.equal(inbox.summary.detected, 5)
  assert.equal(inbox.summary.pending, 5)

  const renewal = inbox.proposals.find((proposal) => proposal.mainId === IDS.existingPeriod)
  assert.equal(renewal.isNew, false)
  assert.equal(renewal.title, 'Banda Antigua · Hermandad de Prueba')
  const year = renewal.changes.find((change) => change.column === 'year_from')
  assert.deepEqual([year.before, year.after], ['2027', '2014'])
  assert.equal(renewal.brotherhood.name, 'Hermandad de Prueba')
  assert.equal(renewal.municipality.name, 'Villa de Prueba')
  assert.deepEqual(renewal.affected.map((entity) => entity.name), ['Hermandad de Prueba', 'Banda Antigua', 'Paso de palio de prueba'])
  assert.equal(renewal.affected[0].publicHref, '/hermandades/hermandad-de-prueba')

  const period = inbox.proposals.find((proposal) => proposal.mainId === IDS.newPeriod)
  assert.equal(period.isNew, true)
  assert.match(period.title, /^Banda Nueva de Prueba \(nueva\)|^Banda Nueva de Prueba/)
  assert.equal(period.sources[0].url, SOURCE_URL)
  assert.equal(period.sources[0].domain, 'ejemplo-cofrade.es')
  assert.ok(period.current.some((line) => line.startsWith('Banda Antigua')), 'quién acompaña hoy en esa Hermandad')

  const link = inbox.proposals.find((proposal) => proposal.table === 'source_links')
  assert.match(link.title, /^Fuentes · Banda Antigua · Hermandad de Prueba/)
  assert.equal(link.sources[0].url, 'https://otra-fuente.es/contrato', 'Fuente existente enlazada por id')

  const tracks = inbox.proposals.find((proposal) => proposal.table === 'band_release_tracks')
  assert.equal(tracks.title, 'Pistas de «Disco de Prueba»')
  assert.equal(tracks.sources[0].batchOnly, true, 'sin fuente propia se avisa con el nombre del lote')
})

test('circuito en dry-run: decidir, editar y simular la publicación con el preflight del importador', async () => {
  const db = database()
  const first = await buildEditorialInbox(readOnlyClient(db), { now })
  const proposals = first.proposals
  const band = proposals.find((proposal) => proposal.table === 'bands')
  const period = proposals.find((proposal) => proposal.mainId === IDS.newPeriod)
  const renewal = proposals.find((proposal) => proposal.mainId === IDS.existingPeriod)
  const tracks = proposals.find((proposal) => proposal.table === 'band_release_tracks')
  const actor = { id: 'u1', name: 'Nacho' }

  let editorial = editorialMetaOf(db.bulk_imports[0])
  editorial = applyDecisions(editorial, [band.key, period.key, renewal.key], { state: 'approved' }, actor, now).editorial
  editorial = applyDecisions(editorial, [tracks.key], { state: 'postponed', note: 'Falta la fuente' }, actor, now).editorial
  const edit = applyEdit(editorial, renewal.key, renewal.mainRecord, { year_from: 2008 }, actor, now)
  assert.deepEqual(validateEditedRecord(renewal.mainRecord, edit.editorial.decisions[renewal.key].edits), [])
  editorial = edit.editorial
  db.bulk_imports[0].metadata = withEditorialMeta(db.bulk_imports[0], editorial)

  const client = readOnlyClient(db)
  const report = await simulatePublication(client, IDS.batch, { now })
  assert.equal(client.writes.length, 0, 'simular no escribe nada')
  assert.deepEqual(report.included.map((entry) => entry.key).sort(), [band.key, period.key, renewal.key].sort())
  assert.equal(report.records.filter((record) => record.table === 'sources').length, 1)
  assert.equal(report.records.find((record) => record.data.id === IDS.existingPeriod).data.year_from, 2008)
  assert.equal(report.preflight.canApply, true, JSON.stringify(report.preflight.errors))
  assert.deepEqual(report.preflight.operations, { insert: 6, update: 1, reuse: 0 })
  assert.ok(report.sections.includes('Música 2027'))
  assert.ok(report.sections.includes('Programa de mano'))
  assert.ok(report.sections.includes('Fichas de Hermandades'))

  const again = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  assert.equal(again.fingerprint, report.fingerprint, 'misma selección, misma huella: no se prepara dos veces')

  const after = await buildEditorialInbox(readOnlyClient(db), { now })
  assert.equal(after.summary.approved, 3)
  assert.equal(after.summary.postponed, 1)
  assert.equal(after.summary.pending, 1)
  const edited = after.proposals.find((proposal) => proposal.mainId === IDS.existingPeriod)
  assert.equal(edited.changes.find((change) => change.column === 'year_from').edited, true)
})

test('una propuesta ya aplicada por otra vía aparece como publicada y no se vuelve a decidir', async () => {
  const db = database()
  const period = db.music_accompaniment_periods.find((row) => row.id === IDS.existingPeriod)
  Object.assign(period, { year_from: 2014, notes: 'Segunda etapa iniciada en 2014.' })
  const inbox = await buildEditorialInbox(readOnlyClient(db), { now })
  const renewal = inbox.proposals.find((proposal) => proposal.mainId === IDS.existingPeriod)
  assert.equal(renewal.state, 'published')
  assert.equal(renewal.publishedVia.existing, true)
})

test('un lote de publicación ya aplicado marca sus propuestas como publicadas', async () => {
  const db = database()
  db.bulk_imports.push({ id: '33333333-3333-4333-8333-333333333333', label: 'Bandeja editorial · Lote musical de prueba', status: 'completed', created_at: '2026-12-09T20:00:00Z', metadata: { editorial_origin_import_id: IDS.batch, editorial_origin_positions: [6] } })
  db.bulk_import_items.push({ id: '44444444-4444-4444-8444-444444444444', import_id: '33333333-3333-4333-8333-333333333333', position: 0, status: 'applied' })
  // El cliente de prueba no filtra por rutas JSON: se emula la columna calculada.
  db.bulk_imports.at(-1)['metadata->>editorial_origin_import_id'] = IDS.batch
  const inbox = await buildEditorialInbox(readOnlyClient(db), { now })
  const renewal = inbox.proposals.find((proposal) => proposal.mainId === IDS.existingPeriod)
  assert.equal(renewal.state, 'published')
  assert.equal(renewal.publishedVia.importId, '33333333-3333-4333-8333-333333333333')
  assert.equal(inbox.batches.length, 1, 'el lote de publicación no aparece como lote de la Bandeja')
})
