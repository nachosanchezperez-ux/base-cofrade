// HC-EDITORIAL-INBOX-01 · Lote sintético con la forma real de los lotes musicales
// (HC-MUSICAL-GROWTH-01 y Archivo musical histórico). Identificadores inventados.

export const IDS = {
  batch: '11111111-1111-4111-8111-111111111111',
  otherBatch: '22222222-2222-4222-8222-222222222222',
  brotherhood: 'b0000000-0000-4000-8000-000000000001',
  step: 'c0000000-0000-4000-8000-000000000001',
  oldBand: 'd0000000-0000-4000-8000-000000000001',
  newBand: 'd0000000-0000-4000-8000-000000000002',
  municipality: 'e0000000-0000-4000-8000-000000000001',
  existingPeriod: 'f0000000-0000-4000-8000-000000000001',
  newPeriod: 'f0000000-0000-4000-8000-000000000002',
  source: 'a0000000-0000-4000-8000-000000000001',
  existingSource: 'a0000000-0000-4000-8000-000000000002',
  linkA: 'a1000000-0000-4000-8000-000000000001',
  linkB: 'a1000000-0000-4000-8000-000000000002',
  linkC: 'a1000000-0000-4000-8000-000000000003',
  release: 'a2000000-0000-4000-8000-000000000001',
  track1: 'a3000000-0000-4000-8000-000000000001',
  track2: 'a3000000-0000-4000-8000-000000000002',
  march: 'a4000000-0000-4000-8000-000000000001',
}

const I = IDS
const item = (position, record, extra = {}) => ({
  id: `99999999-0000-4000-8000-${String(position).padStart(12, '0')}`,
  import_id: I.batch,
  position,
  table_name: record.table,
  operation: record.operation,
  record: { refs: {}, on_conflict: null, ...record },
  status: 'valid',
  validation_errors: [],
  error_text: null,
  result: { state: 'valid', effective_operation: extra.effective || (record.operation === 'upsert' ? 'update' : 'insert') },
})

export const SOURCE_URL = 'https://www.ejemplo-cofrade.es/noticias/la-banda-nueva-acompanara-al-paso-en-2027'

export function batchItems() {
  return [
    item(0, { table: 'sources', operation: 'insert', data: { id: I.source, url: SOURCE_URL, name: 'La Banda Nueva acompañará al paso en 2027', source_type: 'Prensa cofrade' } }),
    // Banda nueva: ficha (entities + bands) con su Fuente.
    item(1, { table: 'entities', operation: 'insert', data: { id: I.newBand, entity_type: 'band', name: 'Banda Nueva de Prueba', slug: 'banda-nueva-de-prueba', status: 'draft' } }),
    item(2, { table: 'bands', operation: 'insert', data: { entity_id: I.newBand, band_type: 'Banda de música', municipality_id: I.municipality, description: 'Formación de prueba.' } }),
    item(3, { table: 'source_links', operation: 'insert', data: { id: I.linkA, entity_id: I.newBand, scope: 'Ficha' }, refs: { source_id: { table: 'sources', column: 'id', match: { url: SOURCE_URL } } } }),
    // Acompañamiento nuevo que depende de la Banda nueva.
    item(4, { table: 'music_accompaniment_periods', operation: 'insert', data: { id: I.newPeriod, brotherhood_entity_id: I.brotherhood, band_entity_id: I.newBand, step_entity_id: I.step, position: 'Tras el paso de palio', outing_type: 'Martes Santo', year_from: 2027, is_current: false, status: 'draft' } }),
    item(5, { table: 'source_links', operation: 'insert', data: { id: I.linkB, music_accompaniment_period_id: I.newPeriod, scope: 'Contrato 2027' }, refs: { source_id: { table: 'sources', column: 'id', match: { url: SOURCE_URL } } } }),
    // Renovación registrada como alta: actualización parcial de un registro existente.
    item(6, { table: 'music_accompaniment_periods', operation: 'upsert', on_conflict: 'id', data: { id: I.existingPeriod, year_from: 2014, notes: 'Segunda etapa iniciada en 2014.' } }, { effective: 'update' }),
    // Fuente nueva para un acompañamiento que ya existe (no viene en el lote).
    item(7, { table: 'source_links', operation: 'insert', data: { id: I.linkC, music_accompaniment_period_id: 'f0000000-0000-4000-8000-000000000099', source_id: I.existingSource, scope: 'Contrato 2027' } }),
    // Pistas de un disco que ya existe: se agrupan por disco.
    item(8, { table: 'band_release_tracks', operation: 'upsert', on_conflict: 'id', data: { id: I.track1, march_entity_id: I.march } }, { effective: 'update' }),
    item(9, { table: 'band_release_tracks', operation: 'upsert', on_conflict: 'id', data: { id: I.track2, march_entity_id: I.march } }, { effective: 'update' }),
  ]
}

export function database({ metadata = {}, items = batchItems() } = {}) {
  return {
    bulk_imports: [{
      id: I.batch,
      label: 'Lote musical de prueba',
      source_name: '01_contratos.json',
      status: 'ready',
      created_at: '2026-12-08T10:00:00Z',
      updated_at: '2026-12-08T10:00:00Z',
      metadata: { mode: 'dry-run', ...metadata },
      expected_items: items.length,
    }],
    bulk_import_items: items,
    audit_log: [],
    entities: [
      { id: I.brotherhood, entity_type: 'brotherhood', name: 'Hermandad de Prueba', slug: 'hermandad-de-prueba', status: 'published' },
      { id: I.step, entity_type: 'step', name: 'Paso de palio de prueba', slug: 'paso-de-palio-de-prueba', status: 'published' },
      { id: I.oldBand, entity_type: 'band', name: 'Banda Antigua', slug: 'banda-antigua', status: 'published' },
      { id: I.march, entity_type: 'march', name: 'Marcha de Prueba', slug: 'marcha-de-prueba', status: 'published' },
    ],
    brotherhoods: [{ entity_id: I.brotherhood, municipality_id: I.municipality, crest_path: null }],
    bands: [{ entity_id: I.oldBand, municipality_id: I.municipality }],
    municipalities: [{ id: I.municipality, name: 'Villa de Prueba', province: 'Sevilla' }],
    music_accompaniment_periods: [
      { id: I.existingPeriod, brotherhood_entity_id: I.brotherhood, band_entity_id: I.oldBand, step_entity_id: I.step, position: 'misterio', outing_type: 'Martes Santo', year_from: 2027, year_to: 2027, is_current: true, status: 'published', notes: 'Renovación confirmada para 2027.', date_from_text: null, public_band_name: null },
      { id: 'f0000000-0000-4000-8000-000000000099', brotherhood_entity_id: I.brotherhood, band_entity_id: I.oldBand, step_entity_id: I.step, position: 'Tras el paso de palio', outing_type: 'Martes Santo', year_from: 2015, year_to: null, is_current: true, status: 'published', public_band_name: null },
    ],
    band_release_tracks: [
      { id: I.track1, release_id: I.release, march_entity_id: null, title: 'Marcha de Prueba' },
      { id: I.track2, release_id: I.release, march_entity_id: null, title: 'Marcha de Prueba (bis)' },
    ],
    band_releases: [{ id: I.release, title: 'Disco de Prueba', band_entity_id: I.oldBand, release_year: 2020 }],
    sources: [{ id: I.existingSource, url: 'https://otra-fuente.es/contrato', name: 'Otra fuente', created_at: '2026-01-01T00:00:00Z' }],
    source_links: [],
    outings: [],
    brotherhood_steps: [],
    brotherhood_images: [],
    image_steps: [],
    events: [],
    cults: [],
    crew_event_steps: [],
    crew_event_agents: [],
    step_personnel_periods: [],
    outing_entities: [],
    entity_media: [],
    media_assets: [],
    document_imports: [],
  }
}
