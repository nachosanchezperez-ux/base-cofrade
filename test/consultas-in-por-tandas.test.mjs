import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { loadPublicRowsInBatches } from '../lib/supabase/public-query-batches.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// HC-AUTOMATION-03 · Supabase recibe los filtros .in() en la URL y rechaza a
// partir de ~16 KB (las igualás fallaron el 16/12 con 26 KB). Las listas que
// crecen con el archivo (todas las Hermandades, convocatorias o marchas) van
// por tandas con el ayudante común, nunca enteras.

test('el ayudante común parte en tandas de 75, une las filas y nombra el error', async () => {
  const sizes = []
  const rows = await loadPublicRowsInBatches(Array.from({ length: 400 }, (_, i) => `id-${i}`), async (batch) => { sizes.push(batch.length); return { data: batch.map((id) => ({ id })), error: null } }, 'Prueba')
  assert.deepEqual(sizes, [75, 75, 75, 75, 75, 25])
  assert.equal(rows.length, 400)
  await assert.rejects(loadPublicRowsInBatches(['a'], async () => ({ data: null, error: { message: 'Bad Request' } }), 'Entidades', { attempts: 1 }), /Entidades: Bad Request/)
  const uuid = '677b6686-f074-4004-8b9e-f51b24f912db'
  assert.ok(encodeURIComponent(`in.(${Array(75).fill(uuid).join(',')})`).length < 4000)
})

const GUARDED = {
  'lib/supabase/crew-events.js': ['eventIds', 'relatedIds', 'brotherhoodIds', 'placeIds', 'municipalityIds'],
  'lib/supabase/brotherhood-directory.js': ['entityIds', 'municipalityIds', 'placeIds'],
  'lib/supabase/brotherhoods.js': ['entityIds'],
  'lib/supabase/musical-repertoires.js': ['marchIds\\)\\s*$', 'allEntityIds'],
}

test('las listas que crecen con el archivo no viajan enteras en una URL', () => {
  for (const [file, lists] of Object.entries(GUARDED)) {
    const source = read(file)
    assert.match(source, /loadPublicRowsInBatches/, `${file} usa el ayudante común`)
    for (const list of lists) {
      const name = list.replace(/\\.*$/, '')
      if (file.endsWith('musical-repertoires.js') && name === 'marchIds') {
        assert.doesNotMatch(source, /from\('marches'\)[^\n]*\.in\('entity_id', marchIds\)/, 'marches por tandas')
        continue
      }
      if (file.endsWith('brotherhoods.js')) {
        assert.doesNotMatch(source, /from\('brotherhoods'\)\s*\n\s*\.select\('entity_id, official_name[^\n]*\n\s*\.in\('entity_id', entityIds\)/, 'directorio por tandas')
        continue
      }
      assert.doesNotMatch(source, new RegExp(`\\.in\\('[a-z_]+', ${name}\\)`), `${file}: ${name} debe ir por tandas`)
    }
  }
  assert.throws(() => read('lib/supabase/in-batches.js'), /ENOENT/, 'Sin un segundo ayudante paralelo')
})
