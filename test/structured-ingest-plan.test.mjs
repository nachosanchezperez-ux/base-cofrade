// HC-INGEST-01A · Planificador puro: duplicados, decisiones y registros del lote.
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseStructuredIngest } from '../lib/ingest/structured/contract.js'
import { buildStructuredBulkRecords, buildStructuredPreview, collectReferences } from '../lib/ingest/structured/plan.js'
import { certifyStructuredPlan } from '../lib/ingest/structured/certify.js'
import { validateBulkImportRecord } from '../lib/panel/bulk-import-config.js'

const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const H = ID(1)
const MUN = ID(2)
const BAND = ID(3)
const BAND2 = ID(4)
const STEP = ID(5)
const IMAGE = ID(6)

function resolutionsFor(records, overrides = {}) {
  const { references } = collectReferences(records)
  const ids = { brotherhood: H, municipality: MUN, band: BAND, step: STEP, image: IMAGE }
  return Object.fromEntries(references.map((reference) => {
    const id = overrides[reference.name] ?? ids[reference.type]
    const candidates = id ? [{ id, name: reference.name, status: 'published' }] : []
    return [reference.key, { ...reference, state: id ? 'exact' : 'new', candidates, defaultId: id || '' }]
  }))
}

function setup(document, existing = {}, decisions = {}, overrides = {}) {
  const parsed = parseStructuredIngest(JSON.stringify(document))
  const resolutions = resolutionsFor(parsed.records, overrides)
  const preview = buildStructuredPreview({ parsed, resolutions, existing, decisions, today: '2026-12-07' })
  return { parsed, preview }
}

const SOURCE = { url: 'https://example.org/convocatoria', titulo: 'Convocatoria' }
let counter = 100
const newId = () => ID(counter++)

test('procesión: mismo tipo, Hermandad y día ya registrado → «ya existe» (regla del alta rápida)', () => {
  const { preview } = setup({ fuente: SOURCE, registros: [
    { tipo: 'procesion', salida: 'Rosario de la Aurora', hermandad: 'Misericordia', fecha: '2026-12-08' },
    { tipo: 'procesion', salida: 'Procesión de Gloria', hermandad: 'Misericordia', fecha: '2026-12-08' },
  ] }, { outings: [{ id: ID(50), brotherhood_entity_id: H, outing_type: 'Rosario de la Aurora', outing_date: '2026-12-08', title: 'Rosario', status: 'published' }] })
  assert.equal(preview.items[0].status, 'duplicate')
  assert.equal(preview.items[0].included, false)
  assert.equal(preview.items[1].status, 'possible')
  assert.equal(preview.items[1].included, true)
})

test('culto: reutiliza el culto del mismo tipo de la Hermandad y añade solo la edición', () => {
  const existing = {
    cults: [{ id: ID(60), brotherhood_entity_id: H, cult_type: 'Triduo', title: 'Triduo', status: 'published', created_at: '2020-01-01' }],
    occurrences: [{ id: ID(61), cult_id: ID(60), start_date: '2025-12-15', end_date: '2025-12-17', status: 'published' }],
  }
  const { parsed, preview } = setup({ fuente: SOURCE, registros: [
    { tipo: 'culto', culto: 'Triduo', hermandad: 'Lanzada', titular: 'Esperanza Divina Enfermera', fecha_inicio: '2026-12-15', fecha_fin: '2026-12-17', hora: '20:00' },
  ] }, existing)
  assert.equal(preview.items[0].status, 'ready')
  assert.equal(preview.items[0].cultId, ID(60))
  const { records } = buildStructuredBulkRecords(preview, { document: parsed.document, newId, seasonYear: 2026 })
  assert.equal(records.filter((record) => record.table === 'cults').length, 0, 'no se duplica el culto')
  const occurrence = records.find((record) => record.table === 'cult_occurrences').data
  assert.equal(occurrence.cult_id, ID(60))
  assert.equal(occurrence.status, 'draft')
  assert.equal(records.filter((record) => record.table === 'cult_occurrence_days').length, 3)
  assert.ok(records.find((record) => record.table === 'source_links').data.cult_occurrence_id)

  const again = setup({ fuente: SOURCE, registros: [{ tipo: 'culto', culto: 'Triduo', hermandad: 'Lanzada', fecha_inicio: '2025-12-16' }] }, existing)
  assert.equal(again.preview.items[0].status, 'duplicate', 'edición ya registrada en esas fechas')
})

test('concierto: misma banda, día y hora ya existe; misma banda a otra hora o mismo horario en la localidad solo avisa', () => {
  const existing = { concerts: [{ entity_id: ID(70), event_date: '2026-12-08', start_time: '13:30:00', name: 'Pasacalles', municipality_id: MUN, bands: [BAND], status: 'published' }] }
  const { preview } = setup({ fuente: SOURCE, registros: [
    { tipo: 'concierto', bandas: ['Banda A'], fecha: '2026-12-08', hora: '13:30', localidad: 'Sevilla' },
    { tipo: 'concierto', titulo: 'Laudes', bandas: ['Banda A'], fecha: '2026-12-08', hora: '18:00', localidad: 'Sevilla' },
    { tipo: 'concierto', bandas: ['Banda B'], fecha: '2026-12-08', hora: '13:30', localidad: 'Sevilla' },
    { tipo: 'concierto', bandas: ['Banda B'], fecha: '2026-12-08', hora: '20:00', localidad: 'Sevilla' },
  ] }, existing, {}, { 'Banda B': BAND2 })
  assert.equal(preview.items[0].status, 'duplicate')
  assert.equal(preview.items[1].status, 'possible')
  assert.equal(preview.items[2].status, 'possible')
  assert.equal(preview.items[3].status, 'ready', 'otra banda a otra hora en la misma ciudad no es ruido')
})

test('cambio musical: periodo solapado de la misma banda ya existe; banda anterior abierta → aviso sin tocarla', () => {
  const existing = { periods: [
    { id: ID(80), brotherhood_entity_id: H, band_entity_id: BAND, step_entity_id: null, position: 'Tras el paso de palio', year_from: 2027, year_to: null, status: 'published' },
    { id: ID(81), brotherhood_entity_id: H, band_entity_id: BAND2, step_entity_id: null, position: 'Tras el paso de palio', year_from: 2019, year_to: null, status: 'published', public_band_name: 'Banda anterior' },
  ] }
  const { preview } = setup({ fuente: SOURCE, registros: [
    { tipo: 'cambio_musical', hermandad: 'H', banda: 'Banda A', posicion: 'Tras el paso de palio', desde: 2027 },
  ] }, existing)
  assert.equal(preview.items[0].status, 'duplicate')
  assert.match(preview.items[0].warnings.map((warning) => warning.message).join(' '), /Sigue abierto el acompañamiento anterior \(Banda anterior/)
})

test('un acto repetido dentro del mismo documento se marca y no entra dos veces', () => {
  const { preview } = setup({ fuente: SOURCE, registros: [
    { tipo: 'iguala', hermandad: 'H', paso: 'P', fecha: '2026-12-12' },
    { tipo: 'iguala', hermandad: 'H', paso: 'P', fecha: '12/12/2026', hora: '10:00' },
  ] })
  assert.equal(preview.items[0].status, 'ready')
  assert.equal(preview.items[1].status, 'duplicate')
  assert.match(preview.items[1].duplicates[0].label, /Repite el registro n\.º 1/)
})

test('una entidad que no existe bloquea el registro: la ingestión no crea fichas', () => {
  const { preview } = setup({ fuente: SOURCE, registros: [{ tipo: 'iguala', hermandad: 'Inexistente', fecha: '2026-12-12' }] }, {}, {}, { Inexistente: '' })
  assert.equal(preview.items[0].status, 'blocked')
  assert.match(preview.items[0].blocking.join(' '), /no existe en Hilo Cofrade/)
  assert.equal(preview.items[0].included, false)
})

test('el editor puede desvincular una entidad opcional o elegir otra candidata', () => {
  const parsed = parseStructuredIngest(JSON.stringify({ fuente: SOURCE, registros: [{ tipo: 'iguala', hermandad: 'H', capataz: 'C', fecha: '2026-12-12' }] }))
  const resolutions = resolutionsFor(parsed.records)
  const agentKey = Object.keys(resolutions).find((key) => key.startsWith('agent:'))
  const preview = buildStructuredPreview({ parsed, resolutions, decisions: { refs: { [agentKey]: '' } }, today: '2026-12-07' })
  assert.deepEqual(preview.items[0].ids.foremen, [])
  assert.equal(preview.items[0].status, 'ready')
})

test('el lote: igualá con Paso y capataz, concierto con bandas y periodo musical; todo en borrador', () => {
  const { parsed, preview } = setup({ fuente: SOURCE, registros: [
    { tipo: 'iguala', hermandad: 'H', paso: 'P', capataz: 'C', fecha: '2026-12-12', hora: '21:00', lugar: 'Casa Hermandad', notas: 'Calzado de salida' },
    { tipo: 'concierto', bandas: ['Banda A'], fecha: '2026-12-20', localidad: 'Sevilla' },
    { tipo: 'cambio_musical', hermandad: 'H', banda: 'Banda A', posicion: 'Tras el paso de palio', desde: 2026, hasta: 2028 },
    { tipo: 'procesion', salida: 'Rosario de la Aurora', hermandad: 'H', titular: 'Virgen', fecha: '2026-12-08', hora: '07:00' },
  ] })
  const built = buildStructuredBulkRecords(preview, { document: parsed.document, newId, seasonYear: 2026, existing: { entitySlugs: [], outingSlugs: [] } })
  for (const record of built.records) {
    assert.deepEqual(validateBulkImportRecord(record).errors, [], record.table)
    if ('status' in record.data) assert.equal(record.data.status, 'draft')
  }
  const crew = built.records.find((record) => record.table === 'events' && record.data.event_category === 'crew_call').data
  assert.equal(crew.start_time, '21:00')
  assert.equal(crew.location_text, 'Casa Hermandad')
  assert.equal(crew.public_notes, 'Calzado de salida')
  const concert = built.records.find((record) => record.table === 'events' && record.data.event_category === 'concert').data
  assert.equal(concert.event_type, 'concierto')
  assert.equal(built.records.find((record) => record.table === 'music_accompaniment_periods').data.is_current, true, '2026–2028 está vigente en la temporada 2026')
  const outing = built.records.find((record) => record.table === 'outings').data
  assert.equal(outing.outing_type, 'Rosario de la Aurora')
  assert.equal(outing.status, 'draft')
  assert.ok(outing.slug)
  assert.equal(built.planned.length, 4)
})

test('los slugs ocupados en la base se evitan', () => {
  const { parsed, preview } = setup({ fuente: SOURCE, registros: [{ tipo: 'iguala', hermandad: 'H', paso: 'P', fecha: '2026-12-12' }] })
  const first = buildStructuredBulkRecords(preview, { document: parsed.document, newId, seasonYear: 2026 })
  const slug = first.records.find((record) => record.table === 'entities').data.slug
  const second = buildStructuredBulkRecords(preview, { document: parsed.document, newId, seasonYear: 2026, existing: { entitySlugs: [slug] } })
  assert.equal(second.records.find((record) => record.table === 'entities').data.slug, `${slug}-2`)
})

test('la certificación previa reutiliza el certificador y asigna cada incidencia a su registro', () => {
  const { parsed, preview } = setup({ fuente: SOURCE, registros: [{ tipo: 'iguala', hermandad: 'H', fecha: '2026-12-12' }] })
  const built = buildStructuredBulkRecords(preview, { document: parsed.document, newId, seasonYear: 2026 })
  const baseSnapshot = { entities: [{ id: H, entity_type: 'brotherhood', name: 'H', slug: 'h', status: 'published', created_at: '2020-01-01', updated_at: '2020-01-01' }], brotherhoods: [{ entity_id: H, municipality_id: MUN, crest_path: null }] }
  const result = certifyStructuredPlan({ baseSnapshot, records: built.records, planned: built.planned, today: '2026-12-07', now: new Date('2026-12-07T12:00:00Z') })
  const issues = result.byIndex[0] || []
  assert.ok(issues.length >= 1)
  assert.ok(issues.some((issue) => /capataz|Paso/i.test(`${issue.title} ${issue.evidence}`)))
})
