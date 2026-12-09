// HC-EDITORIAL-INBOX-01 · Modelo puro de la Bandeja editorial: agrupación de
// filas en propuestas, decisiones idempotentes, ediciones, conflictos, filtros y
// lote de publicación.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyDecisions,
  applyEdit,
  buildPublicationPlan,
  editableColumns,
  editorialMetaOf,
  filterFacets,
  filterProposals,
  groupBatchProposals,
  normalizeFilters,
  stableStringify,
  structuralConflicts,
  summarizeProposals,
} from '../lib/editorial/inbox-model.js'
import { IDS, batchItems, database } from './fixtures/hc-editorial-inbox-01/synthetic.mjs'

const existingMap = () => {
  const db = database()
  const map = new Map()
  for (const row of db.music_accompaniment_periods) map.set(`music_accompaniment_periods:${row.id}`, row)
  for (const row of db.band_release_tracks) map.set(`band_release_tracks:${row.id}`, row)
  return map
}

const group = () => groupBatchProposals(batchItems(), { importId: IDS.batch, existing: existingMap() })
const byTable = (proposals, table) => proposals.filter((proposal) => proposal.table === table)

test('agrupa una ficha nueva (entities + bands) con su Fuente en una sola propuesta', () => {
  const proposals = group()
  const band = byTable(proposals, 'bands')[0]
  assert.ok(band)
  assert.deepEqual(band.tables.sort(), ['bands', 'entities', 'source_links'])
  assert.deepEqual(band.supportPositions, [0], 'la Fuente del lote viaja con la propuesta')
  assert.equal(band.mainId, IDS.newBand)
  assert.equal(proposals.some((proposal) => proposal.table === 'entities'), false, 'la fila entities no es una propuesta aparte')
  assert.equal(proposals.some((proposal) => proposal.table === 'sources'), false, 'las Fuentes son filas de apoyo')
})

test('el acompañamiento nuevo depende de la Banda nueva y lleva su Fuente', () => {
  const proposals = group()
  const band = byTable(proposals, 'bands')[0]
  const period = proposals.find((proposal) => proposal.mainId === IDS.newPeriod)
  assert.deepEqual(period.dependsOn, [band.key])
  assert.ok(period.positions.includes(5), 'su vínculo de Fuente')
  assert.deepEqual(period.supportPositions, [0])
  assert.equal(period.sourceUrls.length, 1)
})

test('las pistas de un mismo disco existente forman una propuesta y la Fuente de un dato existente otra', () => {
  const proposals = group()
  const tracks = byTable(proposals, 'band_release_tracks')
  assert.equal(tracks.length, 1)
  assert.deepEqual(tracks[0].positions, [8, 9])
  const link = byTable(proposals, 'source_links')[0]
  assert.equal(link.linkTarget.column, 'music_accompaniment_period_id')
  assert.deepEqual(link.externalSourceIds, [IDS.existingSource])
  assert.equal(proposals.length, 5)
})

test('las decisiones son idempotentes y «pendiente» deshace sin dejar rastro', () => {
  const actor = { id: 'u1', name: 'Nacho' }
  let editorial = editorialMetaOf({ metadata: {} })
  const first = applyDecisions(editorial, ['4', '6'], { state: 'approved' }, actor)
  assert.equal(first.changes.length, 2)
  editorial = first.editorial
  assert.equal(applyDecisions(editorial, ['4', '6'], { state: 'approved' }, actor).changes.length, 0, 'repetir no cambia nada')
  const noted = applyDecisions(editorial, ['4'], { state: 'approved', note: 'Contrastado' }, actor)
  assert.equal(noted.changes.length, 1, 'una nota nueva sí es un cambio')
  const undone = applyDecisions(noted.editorial, ['4'], { state: 'pending' }, actor)
  assert.equal(undone.editorial.decisions['4'], undefined)
  assert.equal(undone.changes[0].from, 'approved')
  assert.throws(() => applyDecisions(editorial, ['4'], { state: 'published' }, actor), /Decisión no válida/)
})

test('editar solo admite campos de contenido y guarda la diferencia con el original', () => {
  const proposal = group().find((entry) => entry.mainId === IDS.existingPeriod)
  const columns = editableColumns(proposal.mainRecord).map((entry) => entry.column)
  assert.deepEqual(columns.sort(), ['notes', 'year_from'])
  let editorial = editorialMetaOf({ metadata: {} })
  assert.throws(() => applyEdit(editorial, proposal.key, proposal.mainRecord, { id: 'x' }), /no se puede editar/)
  const edited = applyEdit(editorial, proposal.key, proposal.mainRecord, { year_from: '2008', notes: 'Segunda etapa iniciada en 2014.' })
  assert.deepEqual(edited.change.after, { year_from: 2008 }, 'las notas no cambian; el año se convierte en número')
  assert.deepEqual(edited.editorial.decisions[proposal.key].edits, { year_from: 2008 })
  editorial = edited.editorial
  assert.equal(applyEdit(editorial, proposal.key, proposal.mainRecord, { year_from: 2008 }).change, null, 'repetir no cambia nada')
  const reverted = applyEdit(editorial, proposal.key, proposal.mainRecord, { year_from: 2014 })
  assert.equal(reverted.editorial.decisions[proposal.key], undefined, 'volver al original quita la edición')
  assert.throws(() => applyEdit(editorial, proposal.key, proposal.mainRecord, { year_from: 'dos mil' }), /no es un número/)
})

function decorate(proposals, decisions = {}) {
  return proposals.map((proposal) => ({
    ...proposal,
    uid: `${proposal.importId}:${proposal.key}`,
    title: `${proposal.table} ${proposal.key}`,
    decision: decisions[proposal.key] || null,
    state: decisions[proposal.key]?.state || 'pending',
    conflicts: [],
    dependsOnUids: proposal.dependsOn.map((key) => `${proposal.importId}:${key}`),
  }))
}

test('el lote de publicación lleva solo lo aprobado, con sus Fuentes, dependencias y correcciones', () => {
  const items = batchItems()
  const base = group()
  const band = byTable(base, 'bands')[0]
  const period = base.find((proposal) => proposal.mainId === IDS.newPeriod)
  const renewal = base.find((proposal) => proposal.mainId === IDS.existingPeriod)
  const tracks = byTable(base, 'band_release_tracks')[0]

  // Acompañamiento aprobado sin su Banda: se queda fuera y se explica por qué.
  let proposals = decorate(base, { [period.key]: { state: 'approved' }, [renewal.key]: { state: 'approved', edits: { year_from: 2008 } }, [tracks.key]: { state: 'rejected' } })
  let plan = buildPublicationPlan(proposals, items)
  assert.deepEqual(plan.included, [renewal.key])
  assert.equal(plan.blocked[0].key, period.key)
  assert.match(plan.blocked[0].reasons[0], /Necesita también/)
  assert.equal(plan.records[0].data.year_from, 2008, 'la corrección llega al lote')
  assert.equal(items[6].record.data.year_from, 2014, 'el registro original no se toca')

  // Con la Banda aprobada entran las dos, con la Fuente compartida una sola vez.
  proposals = decorate(base, { [period.key]: { state: 'approved' }, [band.key]: { state: 'approved' } })
  plan = buildPublicationPlan(proposals, items)
  assert.deepEqual(plan.included.sort(), [band.key, period.key].sort())
  assert.deepEqual(plan.originPositions, [0, 1, 2, 3, 4, 5])
  assert.equal(plan.records.filter((record) => record.table === 'sources').length, 1)

  // Un conflicto que bloquea deja fuera la propuesta.
  proposals = decorate(base, { [band.key]: { state: 'approved' } })
  proposals.find((proposal) => proposal.key === band.key).conflicts = [{ level: 'block', message: 'P0' }]
  assert.deepEqual(buildPublicationPlan(proposals, items).included, [])

  // Misma entrada, misma salida (huella estable).
  const again = buildPublicationPlan(decorate(base, { [renewal.key]: { state: 'approved' } }), items)
  const twice = buildPublicationPlan(decorate(base, { [renewal.key]: { state: 'approved' } }), items)
  assert.equal(stableStringify(again.records), stableStringify(twice.records))
})

test('conflictos: preflight inválido bloquea, otra versión en otro lote avisa, dependencia rechazada bloquea', () => {
  const items = batchItems()
  items[6] = { ...items[6], status: 'invalid', validation_errors: ['CONFLICT: prueba'] }
  const proposals = decorate(groupBatchProposals(items, { importId: IDS.batch, existing: existingMap() }))
  const copy = { ...proposals.find((proposal) => proposal.mainId === IDS.existingPeriod), importId: IDS.otherBatch, uid: `${IDS.otherBatch}:6`, errors: [], mainRecord: { table: 'music_accompaniment_periods', data: { id: IDS.existingPeriod, year_from: 2015 } } }
  const band = byTable(proposals, 'bands')[0]
  const conflicts = structuralConflicts([...proposals, copy], new Map([[band.uid, { state: 'rejected' }]]))
  const renewal = proposals.find((proposal) => proposal.mainId === IDS.existingPeriod)
  assert.ok(conflicts.get(renewal.uid).some((conflict) => conflict.level === 'block' && conflict.code === 'preflight'))
  assert.ok(conflicts.get(renewal.uid).some((conflict) => conflict.level === 'warn' && conflict.code === 'other-batch'))
  const period = proposals.find((proposal) => proposal.mainId === IDS.newPeriod)
  assert.ok(conflicts.get(period.uid).some((conflict) => conflict.code === 'dependency-rejected'))
})

test('resumen, filtros por estado, Hermandad, municipio, tipo, fuente, lote y fecha', () => {
  const now = new Date('2026-12-09T12:00:00Z')
  const proposals = [
    { uid: 'a', state: 'pending', hasConflict: true, table: 'music_accompaniment_periods', kindLabel: 'Acompañamiento musical', brotherhood: { id: 'h1', name: 'Hermandad 1' }, municipality: { id: 'm1', name: 'Utrera' }, sourceDomains: ['elpespunte.es'], importId: 'l1', batchLabel: 'Lote 1', detectedAt: '2026-12-08T10:00:00Z', title: 'Banda A · Hermandad 1' },
    { uid: 'b', state: 'approved', hasConflict: false, table: 'bands', kindLabel: 'Ficha de Banda', brotherhood: null, municipality: { id: 'm2', name: 'Écija' }, sourceDomains: [], importId: 'l2', batchLabel: 'Lote 2', detectedAt: '2026-11-01T10:00:00Z', title: 'Ficha de Banda B' },
    { uid: 'c', state: 'published', hasConflict: true, table: 'bands', kindLabel: 'Ficha de Banda', brotherhood: null, municipality: null, sourceDomains: [], importId: 'l2', batchLabel: 'Lote 2', detectedAt: '2026-11-01T10:00:00Z', title: 'Ficha de Banda C' },
  ]
  assert.deepEqual(summarizeProposals(proposals), { detected: 3, pending: 1, approved: 1, postponed: 0, rejected: 0, published: 1, conflicts: 1 })
  assert.equal(normalizeFilters({}).estado, 'pendientes')
  assert.equal(normalizeFilters({ estado: 'otra' }).estado, 'pendientes')
  const ids = (filters) => filterProposals(proposals, filters, now).map((proposal) => proposal.uid)
  assert.deepEqual(ids({}), ['a'])
  assert.deepEqual(ids({ estado: 'conflictos' }), ['a'], 'una publicada no cuenta como conflicto')
  assert.deepEqual(ids({ estado: 'todas', hermandad: 'h1' }), ['a'])
  assert.deepEqual(ids({ estado: 'todas', municipio: 'm2' }), ['b'])
  assert.deepEqual(ids({ estado: 'todas', tipo: 'bands' }), ['b', 'c'])
  assert.deepEqual(ids({ estado: 'todas', fuente: 'elpespunte.es' }), ['a'])
  assert.deepEqual(ids({ estado: 'todas', lote: 'l2' }), ['b', 'c'])
  assert.deepEqual(ids({ estado: 'todas', desde: '7' }), ['a'])
  assert.deepEqual(ids({ estado: 'todas', q: 'banda b' }), ['b'])
  const facets = filterFacets(proposals)
  assert.deepEqual(facets.kinds.map((kind) => [kind.id, kind.count]), [['music_accompaniment_periods', 1], ['bands', 2]])
})
