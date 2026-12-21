import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { classifyBrotherhoodImages } from '../lib/brotherhood-image-relations.js'
import { buildSourceLinkOrFilters } from '../lib/brotherhood-source-scope.js'
import { loadBrotherhoodEntityGroups } from '../lib/supabase/brotherhood-entity-groups.js'

function client(rows = [], failure = () => null) {
  const requests = []
  return {
    requests,
    from(table) {
      const request = { table }
      requests.push(request)
      const query = {
        select(columns) { request.columns = columns; return query },
        in(column, ids) { request.idColumn = column; request.ids = ids; return query },
        eq(column, value) { request.filter = [column, value]; return query },
        then(resolve, reject) {
          const error = failure(request)
          return Promise.resolve({
            data: error ? null : rows.filter((row) => request.ids.includes(row.id) && row.status === 'published'),
            error,
          }).then(resolve, reject)
        },
      }
      return query
    },
  }
}

test('una sola consulta sustituye los cuatro grupos sin mezclar entidades ni repetir IDs', async () => {
  const image = { id: 'image', entity_type: 'image', status: 'published' }
  const step = { id: 'step', entity_type: 'step', status: 'published' }
  const asset = { id: 'asset', entity_type: 'heritage_asset', status: 'published' }
  const band = { id: 'band', entity_type: 'band', status: 'published' }
  const supabase = client([image, step, asset, band])
  const groups = [['image', 'image', null], ['step'], ['asset', 'image'], ['band']]
  const original = structuredClone(groups)

  assert.deepEqual(await loadBrotherhoodEntityGroups(supabase, groups), [[image], [step], [image, asset], [band]])
  assert.equal(supabase.requests.length, 1)
  assert.deepEqual(supabase.requests[0], {
    table: 'entities',
    columns: 'id, entity_type, name, slug, summary, status',
    idColumn: 'id',
    ids: ['image', 'step', 'asset', 'band'],
    filter: ['status', 'published'],
  })
  assert.deepEqual(groups, original)
})

test('agentes y acontecimientos también comparten lectura conservando grupos vacíos', async () => {
  const agent = { id: 'agent', status: 'published' }
  const event = { id: 'event', status: 'published' }
  const supabase = client([agent, event])
  assert.deepEqual(await loadBrotherhoodEntityGroups(supabase, [['agent'], [], ['event']]), [[agent], [], [event]])
  assert.equal(supabase.requests.length, 1)
})

test('no consulta grupos vacíos y conserva una salida por grupo', async () => {
  const supabase = client()
  assert.deepEqual(await loadBrotherhoodEntityGroups(supabase), [])
  assert.deepEqual(await loadBrotherhoodEntityGroups(supabase, [[], [null, ''], undefined]), [[], [], []])
  assert.equal(supabase.requests.length, 0)
})

test('no devuelve entidades no publicadas ni inventa entidades ausentes', async () => {
  const published = { id: 'published', status: 'published' }
  const supabase = client([published, { id: 'draft', status: 'draft' }])
  assert.deepEqual(await loadBrotherhoodEntityGroups(supabase, [['published', 'draft', 'missing']]), [[published]])
})

test('divide grupos grandes en lotes acotados sin perder entidades', async () => {
  const rows = Array.from({ length: 321 }, (_, i) => ({ id: `id-${i}`, status: 'published' }))
  const supabase = client(rows)
  const groups = [rows.slice(0, 170).map((row) => row.id), rows.slice(170).map((row) => row.id)]
  assert.deepEqual(await loadBrotherhoodEntityGroups(supabase, groups), [rows.slice(0, 170), rows.slice(170)])
  assert.equal(supabase.requests.length, 3)
  assert.ok(supabase.requests.every((request) => request.ids.length <= 150))
})

test('un lote fallido rechaza la lectura completa, no devuelve datos parciales cacheables', async () => {
  const rows = Array.from({ length: 151 }, (_, i) => ({ id: `id-${i}`, status: 'published' }))
  const supabase = client(rows, (request) => request.ids.includes('id-150') ? { message: 'gateway timeout' } : null)
  await assert.rejects(loadBrotherhoodEntityGroups(supabase, [rows.map((row) => row.id)]), /entidades relacionadas.*gateway timeout/)
})

test('el loader real usa dos rondas agrupadas y conserva imágenes, pasos, patrimonio, bandas, agentes y eventos', async () => {
  const entities = ['hermandad', 'imagen', 'paso', 'pieza', 'banda', 'autor', 'evento']
    .map((id) => ({ id, name: id, slug: id, status: 'published', entity_type: id === 'hermandad' ? 'brotherhood' : id }))
  const rows = {
    entities,
    brotherhoods: [{ entity_id: 'hermandad' }],
    brotherhood_images: [{ brotherhood_entity_id: 'hermandad', image_entity_id: 'imagen', relation_type: 'titular', status: 'published' }],
    brotherhood_steps: [{ brotherhood_entity_id: 'hermandad', step_entity_id: 'paso', status: 'published' }],
    heritage_assets: [{ entity_id: 'pieza', parent_entity_id: 'hermandad', asset_type: 'Bordado' }],
    music_accompaniment_periods: [{ id: 'periodo', brotherhood_entity_id: 'hermandad', band_entity_id: 'banda', step_entity_id: 'paso', is_current: true, status: 'published' }],
    entity_relations: [
      { source_entity_id: 'autor', target_entity_id: 'imagen', relation_type: 'author_of', status: 'published' },
      { source_entity_id: 'evento', target_entity_id: 'hermandad', relation_type: 'involves', status: 'published' },
    ],
    step_phases: [{ id: 'fase', step_entity_id: 'paso', status: 'published' }],
    step_phase_agents: [{ step_phase_id: 'fase', agent_entity_id: 'autor', role_name: 'Orfebre' }],
  }
  const requests = []
  const supabase = {
    from(table) {
      const request = { table, filters: [] }
      requests.push(request)
      let single = false
      const query = {
        select() { return query },
        eq(column, value) { request.filters.push((row) => row[column] === value); return query },
        in(column, ids) {
          if (table === 'entities' && column === 'id') request.ids = ids
          request.filters.push((row) => ids.includes(row[column])); return query
        },
        order() { return query },
        limit() { return query },
        or() { return query },
        maybeSingle() { single = true; return query },
        then(resolve, reject) {
          const matches = (rows[table] || []).filter((row) => request.filters.every((filter) => filter(row)))
          return Promise.resolve({ data: single ? matches[0] || null : matches, error: null }).then(resolve, reject)
        },
      }
      return query
    },
  }
  const source = readFileSync(new URL('../lib/supabase/brotherhoods.js', import.meta.url), 'utf8')
    .replace(/^import .*\n/gm, '').replace(/^export /gm, '')
  const dependencies = { hermandades: [], createClient: () => supabase, loadBrotherhoodEntityGroups, classifyBrotherhoodImages, buildSourceLinkOrFilters }
  const load = new Function(...Object.keys(dependencies), `${source}\nreturn loadBrotherhoodFromSupabase`)(...Object.values(dependencies))
  const result = await load('hermandad')

  assert.deepEqual(requests.filter((request) => request.ids).map((request) => request.ids), [
    ['imagen', 'paso', 'pieza', 'banda'], ['autor', 'evento'],
  ])
  assert.equal(result.imagenes[0].nombre, 'imagen')
  assert.equal(result.imagenes[0].autor, 'autor')
  assert.equal(result.pasos[0].nombre, 'paso')
  assert.equal(result.pasos[0].fases[0].agentes[0].nombre, 'autor')
  assert.equal(result.patrimonio[0].nombre, 'pieza')
  assert.equal(result.acompanamientoActual[0].banda, 'banda')
  assert.equal(result.acontecimientos[0].titulo, 'evento')
})
