import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { selectAllRows } from '../lib/supabase/query-all.js'

test('El directorio pagina las entidades de imagen con el mismo criterio que los perfiles', () => {
  const source = readFileSync(new URL('../lib/supabase/directories.js', import.meta.url), 'utf8')
  assert.match(source, /selectAllRows\(\(\) => supabase\.from\('entities'\)\.select\([^)]+\)\.eq\('entity_type', 'image'\)[^\n]*\.order\('name'\)\)/)
})

test('Un corte entre nombres iguales conserva todas las imágenes por id estable', async () => {
  for (const n of [999, 1000, 1001, 1015, 2000, 2001]) {
    const input = Array.from({ length: n }, (_, index) => ({ id: n - index, name: 'Esperanza' }))
    const { data, error } = await selectAllRows(() => {
      const fields = []
      const query = {
        order(field) { fields.push(field); return this },
        range(from, to) {
          assert.deepEqual(fields, ['name', 'id'])
          const ordered = [...input].sort((a, b) => a.id - b.id)
          return { data: ordered.slice(from, Math.min(to + 1, from + 1000)), error: null }
        },
      }
      return query.order('name')
    })
    assert.equal(error, null)
    assert.deepEqual(data.map(row => row.id), Array.from({ length: n }, (_, index) => index + 1))
  }
})
