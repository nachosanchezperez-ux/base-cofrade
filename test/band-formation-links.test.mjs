import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadBandFormationLinks } from '../lib/bands/formation-links.js'

const relation = (source, target, type = 'juvenile_counterpart_of', status = 'published') => ({
  source_entity_id: source, target_entity_id: target, relation_type: type, status,
})
const entity = (id, name, entity_type = 'band', status = 'published') => ({ id, name, slug: id, entity_type, status })

function fakeSupabase(tables, calls = []) {
  return {
    from(table) {
      calls.push(table)
      let data = tables[table] || []
      const client = {
        select() { return client },
        eq(key, value) { data = data.filter((row) => row[key] === value); return client },
        in(key, values) { data = data.filter((row) => values.includes(row[key])); return client },
        or(expression) {
          const [source, target] = expression.split(',')
          data = data.filter((row) => source === 'source_entity_id.eq.' + row.source_entity_id
            || target === 'target_entity_id.eq.' + row.target_entity_id)
          return client
        },
        then(resolve) { return resolve({ data, error: null }) },
      }
      return client
    },
  }
}

test('muestra la titular y la juvenil en ambos sentidos con una sola relación', async () => {
  const client = fakeSupabase({
    entity_relations: [relation('juvenil', 'titular'), relation('juvenil', 'titular')],
    entities: [entity('juvenil', 'Juvenil'), entity('titular', 'Titular')],
    bands: [{ entity_id: 'juvenil' }, { entity_id: 'titular' }],
  })
  assert.deepEqual(await loadBandFormationLinks(client, 'juvenil'), [{ name: 'Titular', slug: 'titular', role: 'senior' }])
  assert.deepEqual(await loadBandFormationLinks(client, 'titular'), [{ name: 'Juvenil', slug: 'juvenil', role: 'junior' }])
})

test('excluye vínculos no publicados, genéricos, a sí misma y sin banda pública', async () => {
  const client = fakeSupabase({
    entity_relations: [
      relation('juvenil', 'juvenil'),
      relation('juvenil', 'culto'),
      relation('juvenil', 'borrador'),
      relation('juvenil', 'sin-ficha'),
      relation('juvenil', 'privada', 'juvenile_counterpart_of', 'draft'),
      relation('juvenil', 'otra', 'part_of'),
      relation('ajena', 'otra'),
    ],
    entities: [
      entity('juvenil', 'Juvenil'),
      entity('otra', 'Otra'),
      entity('borrador', 'Borrador', 'band', 'draft'),
      entity('culto', 'Culto', 'event'),
      entity('sin-ficha', 'Sin ficha'),
      entity('privada', 'Privada'),
    ],
    bands: ['juvenil', 'otra', 'borrador', 'culto', 'privada'].map((entity_id) => ({ entity_id })),
  })
  assert.deepEqual(await loadBandFormationLinks(client, 'juvenil'), [])
})

test('no consulta perfiles si la banda no tiene relaciones', async () => {
  const calls = []
  assert.deepEqual(await loadBandFormationLinks(fakeSupabase({}, calls), 'banda'), [])
  assert.deepEqual(calls, ['entity_relations'])
})
