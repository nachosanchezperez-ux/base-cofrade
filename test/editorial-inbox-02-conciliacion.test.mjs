// HC-EDITORIAL-INBOX-02 · Conciliación editorial: regresiones de lo que se vio en
// producción el 10/12/2026 con «HC-PATRIMONIO-CORTEJO-01 · 25 cruces de guía»
// (44 propuestas: 34 aprobadas, 10 aplazadas; lote de publicación 565b800d con
// 168/168 filas aplicadas y el resumen del origen congelado en 0 publicadas).
// Sin red: base sintética en memoria.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'

register('../scripts/structured-ingest/next-alias-hooks.mjs', import.meta.url)

const { createFakeSupabase } = await import('../scripts/structured-ingest/fake-supabase.mjs')
const { buildEditorialInbox, refreshEditorialSummary, simulatePublication } = await import('../lib/editorial/inbox-data.js')
const {
  applyDecisions,
  buildPublicationPlan,
  cortejoZone,
  duplicateAccompaniments,
  editorialMetaOf,
  isUnderEditorialReview,
  withEditorialMeta,
} = await import('../lib/editorial/inbox-model.js')
const { IDS, database } = await import('./fixtures/hc-editorial-inbox-01/synthetic.mjs')

const now = new Date('2026-12-10T18:30:00Z')
const actor = { id: 'u1', name: 'Nacho' }
const PUBLICATION = '565b800d-0000-4000-8000-000000000001'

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

// Solo admite `update(...).eq().eq().select()` en bulk_imports: lo que hace el
// resumen de la Bandeja (control de concurrencia por updated_at).
function summaryWriterClient(db) {
  const writes = []
  const fake = createFakeSupabase(db)
  return {
    writes,
    from(table) {
      const query = fake.from(table)
      query.update = (values) => {
        if (table !== 'bulk_imports') throw new Error(`escritura no permitida en ${table}`)
        const filters = []
        const chain = {
          eq(column, value) { filters.push([column, value]); return chain },
          select() {
            const rows = db.bulk_imports.filter((row) => filters.every(([column, value]) => row[column] === value))
            for (const row of rows) Object.assign(row, values)
            writes.push({ table, ids: rows.map((row) => row.id), values })
            return Promise.resolve({ data: rows.map((row) => ({ id: row.id })), error: null })
          },
        }
        return chain
      }
      for (const method of ['insert', 'upsert', 'delete']) query[method] = () => { throw new Error('solo lectura') }
      return query
    },
  }
}

function decide(db, keys, state) {
  const batch = db.bulk_imports[0]
  const result = applyDecisions(editorialMetaOf(batch), keys, { state }, actor, now)
  batch.metadata = withEditorialMeta(batch, result.editorial)
}

// Emula «Preparar» + «Aplicar en Importar»: lote de publicación con las
// posiciones de origen del informe y sus filas en `applied`; lo aplicado entra
// en las tablas para que el preflight lo resuelva en la base.
function publish(db, report, { id = PUBLICATION, status = 'completed', itemStatus = 'applied' } = {}) {
  db.bulk_imports.push({
    id,
    label: `Bandeja editorial · ${db.bulk_imports[0].label}`,
    status,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    metadata: { mode: 'editorial-publication', editorial_origin_import_id: IDS.batch, editorial_origin_positions: report.originPositions, editorial_fingerprint: report.fingerprint },
    'metadata->>editorial_origin_import_id': IDS.batch,
  })
  report.originPositions.forEach((originPosition, index) => {
    db.bulk_import_items.push({ id: `${id.slice(0, 24)}${String(index).padStart(12, '0')}`, import_id: id, position: index, status: itemStatus })
  })
  const origin = db.bulk_imports[0]
  const editorial = editorialMetaOf(origin)
  origin.metadata = withEditorialMeta(origin, { ...editorial, publications: [...editorial.publications, { fingerprint: report.fingerprint, at: now.toISOString(), by: actor.id, import_id: id }] })
  if (itemStatus !== 'applied') return
  for (const record of report.records) {
    if (record.table === 'sources') db.sources.push({ ...record.data, created_at: now.toISOString() })
    if (record.table === 'entities') db.entities.push({ ...record.data })
    if (record.table === 'bands') db.bands.push({ ...record.data })
    if (record.table === 'music_accompaniment_periods') {
      const existing = db.music_accompaniment_periods.find((row) => row.id === record.data.id)
      if (existing) Object.assign(existing, record.data)
      else db.music_accompaniment_periods.push({ ...record.data })
    }
    if (record.table === 'source_links') db.source_links.push({ ...record.data })
  }
}

async function proposalsOf(db) {
  const inbox = await buildEditorialInbox(readOnlyClient(db), { now, certify: false })
  const find = (predicate) => inbox.proposals.find(predicate)
  return {
    inbox,
    band: find((proposal) => proposal.table === 'bands'),
    period: find((proposal) => proposal.mainId === IDS.newPeriod),
    renewal: find((proposal) => proposal.mainId === IDS.existingPeriod),
    tracks: find((proposal) => proposal.table === 'band_release_tracks'),
  }
}

test('las aprobadas aplicadas por su lote de publicación pasan a publicadas y salen de pendientes', async () => {
  const db = database()
  const { band, period, renewal, tracks } = await proposalsOf(db)
  decide(db, [band.key, period.key, renewal.key], 'approved')
  decide(db, [tracks.key], 'postponed')
  const report = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  assert.equal(report.preflight.canApply, true, JSON.stringify(report.preflight.errors))
  publish(db, report)

  const after = await buildEditorialInbox(readOnlyClient(db), { now, certify: false })
  assert.equal(after.summary.published, 3, 'las tres aprobadas, publicadas')
  assert.equal(after.summary.approved, 0, 'ninguna aprobada sin publicar')
  assert.equal(after.summary.postponed, 1, 'la aplazada sigue aplazada')
  assert.equal(after.summary.pending, 1, 'solo queda pendiente la que nadie decidió')
  for (const proposal of after.proposals.filter((entry) => entry.state === 'published')) {
    assert.equal(proposal.publishedVia.importId, PUBLICATION)
  }
  assert.equal(after.batches.length, 1, 'el lote de publicación no es un lote de la Bandeja')
})

test('el resumen del lote de origen se recalcula sin abrir la Bandeja (contador del Panel)', async () => {
  const db = database()
  const { band, period, renewal, tracks } = await proposalsOf(db)
  decide(db, [band.key, period.key, renewal.key], 'approved')
  decide(db, [tracks.key], 'postponed')
  const report = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  // Resumen guardado justo al preparar, antes de aplicar: 0 publicadas.
  db.bulk_imports[0].metadata.editorial.summary = { detected: 5, pending: 1, approved: 3, postponed: 1, rejected: 0, published: 0, conflicts: 0, computed_at: now.toISOString() }
  publish(db, report)

  const client = summaryWriterClient(db)
  const summary = await refreshEditorialSummary(client, IDS.batch, { now })
  assert.equal(summary.published, 3)
  assert.equal(client.writes.length, 1, 'una sola escritura: el resumen del origen')
  assert.deepEqual(client.writes[0].ids, [IDS.batch])
  const stored = db.bulk_imports[0].metadata.editorial
  assert.equal(stored.summary.published, 3)
  assert.equal(stored.summary.approved, 0)
  assert.equal(Object.keys(stored.decisions).length, 4, 'las decisiones no se tocan')

  const again = summaryWriterClient(db)
  await refreshEditorialSummary(again, IDS.batch, { now })
  assert.equal(again.writes.length, 0, 'idempotente: sin cambios no se vuelve a escribir')
})

test('segunda aplicación del expediente: Importar lo bloquea aunque se deshagan las decisiones', () => {
  const origin = { status: 'ready', metadata: { editorial: { decisions: { 4: { state: 'approved' } }, publications: [] } } }
  assert.equal(isUnderEditorialReview(origin), true)
  const undone = { status: 'ready', metadata: { editorial: { decisions: {}, publications: [{ fingerprint: 'abc', import_id: PUBLICATION }] } } }
  assert.equal(isUnderEditorialReview(undone), true, 'con un lote de publicación preparado sigue bloqueado')
  assert.equal(isUnderEditorialReview({ metadata: { editorial_origin_import_id: IDS.batch, editorial: { decisions: { 1: {} } } } }), false, 'el lote de publicación sí se aplica')
  assert.equal(isUnderEditorialReview({ metadata: { mode: 'dry-run' } }), false, 'un lote sin Bandeja se aplica como siempre')

  const importer = readFileSync(new URL('../app/panel/(protected)/datos/importar/actions.js', import.meta.url), 'utf8')
  assert.match(importer, /\['ready', 'processing'\]\.includes\(batch\.status\) && isUnderEditorialReview\(batch\)/)
  assert.match(importer, /refreshEditorialSummary\(supabase, originId\)/)
})

test('segunda preparación: con todo publicado no hay nada que preparar', async () => {
  const db = database()
  const { band, period, renewal } = await proposalsOf(db)
  decide(db, [band.key, period.key, renewal.key], 'approved')
  const report = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  publish(db, report)
  const second = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  assert.equal(second.recordCount, 0, 'Preparar respondería «No hay propuestas aprobadas listas para publicar»')
  assert.deepEqual(second.included, [])
})

test('una aplazada aprobada después no vuelve a llevar la Fuente ya aplicada', async () => {
  const db = database()
  const { band, period, renewal } = await proposalsOf(db)
  decide(db, [band.key, renewal.key], 'approved')
  decide(db, [period.key], 'postponed')
  const first = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  assert.ok(first.originPositions.includes(0), 'la Fuente compartida viaja con la Banda')
  publish(db, first)

  decide(db, [period.key], 'approved')
  const second = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  assert.deepEqual(second.included.map((entry) => entry.key), [period.key])
  assert.deepEqual(second.alreadyApplied, [0])
  assert.equal(second.originPositions.includes(0), false)
  assert.equal(second.records.some((record) => record.table === 'sources'), false)
  assert.equal(second.preflight.canApply, true, JSON.stringify(second.preflight.errors))
})

test('si una posición llega en dos lotes de publicación, manda la ya aplicada', async () => {
  const db = database()
  const { renewal } = await proposalsOf(db)
  decide(db, [renewal.key], 'approved')
  const report = await simulatePublication(readOnlyClient(db), IDS.batch, { now })
  // Primero, en la lista, uno preparado sin aplicar; después, el aplicado.
  publish(db, report, { id: '565b800d-0000-4000-8000-0000000000aa', status: 'ready', itemStatus: 'valid' })
  publish(db, report)
  const after = await buildEditorialInbox(readOnlyClient(db), { now, certify: false })
  const proposal = after.proposals.find((entry) => entry.mainId === IDS.existingPeriod)
  assert.equal(proposal.state, 'published')
  assert.equal(proposal.publishedVia.importId, PUBLICATION)
  assert.equal(after.appliedPositionsByBatch.get(IDS.batch).has(report.originPositions[0]), true)
})

test('el plan de publicación omite las filas ya aplicadas y lo informa', () => {
  const proposals = [{ key: '4', state: 'approved', positions: [4, 5], supportPositions: [0], dependsOn: [], conflicts: [], mainPosition: 4, decision: null }]
  const items = [0, 4, 5].map((position) => ({ position, record: { table: position === 0 ? 'sources' : 'x', data: { id: String(position) } } }))
  const plan = buildPublicationPlan(proposals, items, { appliedPositions: new Set([0]) })
  assert.deepEqual(plan.originPositions, [4, 5])
  assert.deepEqual(plan.alreadyApplied, [0])
  assert.deepEqual(buildPublicationPlan(proposals, items).originPositions, [0, 4, 5], 'sin publicaciones previas, igual que antes')
})

// ── Esperanza de Triana 2027: los acompañamientos ya existen ────────────────

const TRIANA = {
  brotherhood: 'f3f06e37-0000-4000-8000-000000000001',
  palio: '81f272ef-0000-4000-8000-000000000001',
  sanJuan: '75800453-0000-4000-8000-000000000001',
  santaAna: '49b5a3e0-0000-4000-8000-000000000001',
  outing2027: '3f624f69-0000-4000-8000-000000000001',
}
const trianaPeriods = [
  { id: 'a19e9e47-0000-4000-8000-000000000001', brotherhood_entity_id: TRIANA.brotherhood, band_entity_id: TRIANA.sanJuan, step_entity_id: null, position: 'Cruz de Guía', year_from: 2027, year_to: null, status: 'published' },
  { id: '2113e48e-0000-4000-8000-000000000001', brotherhood_entity_id: TRIANA.brotherhood, band_entity_id: TRIANA.santaAna, step_entity_id: TRIANA.palio, position: 'Tras el paso de palio de Nuestra Señora de la Esperanza de Triana', year_from: 2027, year_to: null, status: 'published' },
  { id: '78b9ed06-0000-4000-8000-000000000001', brotherhood_entity_id: TRIANA.brotherhood, band_entity_id: TRIANA.santaAna, step_entity_id: TRIANA.palio, position: 'Tras el paso de palio de Nuestra Señora de la Esperanza de Triana', year_from: 2004, year_to: 2018, status: 'published' },
]

test('Triana: un alta de Santa Ana 2004 tras el palio repite la etapa 2004–2018', () => {
  const row = { table: 'music_accompaniment_periods', data: { id: 'cce9b08c-0000-4000-8000-000000000001', brotherhood_entity_id: TRIANA.brotherhood, band_entity_id: TRIANA.santaAna, step_entity_id: TRIANA.palio, position: 'Acompañamiento del paso', year_from: 2004, year_to: 2004 } }
  assert.deepEqual(duplicateAccompaniments(row, trianaPeriods).map((period) => period.id), ['78b9ed06-0000-4000-8000-000000000001'])
  const older = { ...row, data: { ...row.data, year_from: 1980, year_to: 1992 } }
  assert.deepEqual(duplicateAccompaniments(older, trianaPeriods), [], 'otra época: no es duplicado')
})

test('Triana: San Juan Evangelista en Cruz de Guía no se confunde con el palio', () => {
  assert.equal(cortejoZone('Cruz de Guía · sección juvenil'), 'cruz')
  assert.equal(cortejoZone('Tras el paso de palio'), 'paso')
  const atPalio = { table: 'music_accompaniment_periods', data: { id: 'a0000000-0000-4000-8000-0000000000ab', brotherhood_entity_id: TRIANA.brotherhood, band_entity_id: TRIANA.sanJuan, step_entity_id: TRIANA.palio, position: 'Tras el paso de palio', year_from: 2027 } }
  assert.deepEqual(duplicateAccompaniments(atPalio, trianaPeriods), [], 'misma Banda en otro sitio del cortejo: no es duplicado')
  const again = { table: 'music_accompaniment_periods', data: { id: 'b0000000-0000-4000-8000-0000000000cd', brotherhood_entity_id: TRIANA.brotherhood, band_entity_id: TRIANA.sanJuan, position: 'Cruz de Guía', year_from: 2027 } }
  assert.deepEqual(duplicateAccompaniments(again, trianaPeriods).map((period) => period.id), ['a19e9e47-0000-4000-8000-000000000001'])
})

test('Triana: el puesto por salida de Santa Ana en 2027 convive con su acompañamiento (no es duplicado)', () => {
  // Por diseño, la salida 2027 lleva su puesto musical además del acompañamiento
  // (así está en 241 de 256 estaciones de penitencia publicadas).
  const assignment = { table: 'outing_music_assignments', data: { id: '5b6ca1ad-0000-4000-8000-000000000001', band_entity_id: TRIANA.santaAna, music_position_id: '40ac945e-0000-4000-8000-000000000001' } }
  assert.deepEqual(duplicateAccompaniments(assignment, trianaPeriods), [])
})

test('la Bandeja avisa (sin bloquear) de un alta que repetiría un acompañamiento existente', async () => {
  const db = database()
  const item = db.bulk_import_items.find((row) => row.position === 4)
  // El mismo acompañamiento que ya existe (f…099, desde 2015), con otra clave.
  Object.assign(item.record.data, { band_entity_id: IDS.oldBand, year_from: 2020, year_to: 2020 })
  const inbox = await buildEditorialInbox(readOnlyClient(db), { now, certify: false })
  const proposal = inbox.proposals.find((entry) => entry.mainId === IDS.newPeriod)
  const warning = proposal.conflicts.find((conflict) => conflict.code === 'duplicate')
  assert.ok(warning, JSON.stringify(proposal.conflicts))
  assert.equal(warning.level, 'warn')
  assert.match(warning.message, /^Ya está documentado: Banda Antigua \(Tras el paso de palio · desde 2015\)/)
  assert.equal(proposal.hasBlockingConflict, false, 'el editor decide: no bloquea la aprobación')
  assert.equal(inbox.summary.conflicts, 1)

  const clean = await buildEditorialInbox(readOnlyClient(database()), { now, certify: false })
  assert.equal(clean.proposals.flatMap((entry) => entry.conflicts).filter((conflict) => conflict.code === 'duplicate').length, 0, 'la Banda nueva no duplica nada')
})
