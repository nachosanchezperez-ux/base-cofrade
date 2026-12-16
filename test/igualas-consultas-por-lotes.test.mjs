import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { IN_BATCH_SIZE, inBatches, selectInBatches } from '../lib/supabase/in-batches.js'

test('tandas de 100 identificadores únicos, sin vacíos', () => {
  const ids = Array.from({ length: 623 }, (_, index) => `id-${index % 600}`)
  const batches = inBatches([...ids, '', null])
  assert.equal(batches.length, 6)
  assert.ok(batches.every((batch) => batch.length <= IN_BATCH_SIZE))
  assert.equal(batches.flat().length, 600)
  assert.deepEqual(inBatches([]), [])
})

test('una tanda de 100 uuid cabe de sobra en la URL (≈ 3,7 KB)', () => {
  const uuid = '677b6686-f074-4004-8b9e-f51b24f912db'
  const url = `in.(${Array(IN_BATCH_SIZE).fill(uuid).join(',')})`
  assert.ok(encodeURIComponent(url).length < 8000)
})

test('une las filas de todas las tandas y propaga el error de cualquiera', async () => {
  const calls = []
  const rows = await selectInBatches(Array.from({ length: 250 }, (_, i) => i + 1), async (batch) => { calls.push(batch.length); return { data: batch.map((id) => ({ id })), error: null } }, (result) => { if (result.error) throw new Error(result.error.message); return result.data })
  assert.deepEqual(calls, [100, 100, 50])
  assert.equal(rows.length, 250)
  assert.deepEqual(await selectInBatches([], async () => { throw new Error('no debe llamarse') }, (r) => r), [])
  await assert.rejects(selectInBatches([1, 2], async () => ({ data: null, error: { message: 'Bad Request' } }), (result) => { if (result.error) throw new Error(`Entidades: ${result.error.message}`); return result.data }), /Entidades: Bad Request/)
})

test('el calendario de igualás ya no manda listas enteras en una sola URL', () => {
  const source = readFileSync(new URL('../lib/supabase/crew-events.js', import.meta.url), 'utf8')
  for (const list of ['eventIds', 'relatedIds', 'brotherhoodIds', 'placeIds', 'municipalityIds']) {
    assert.doesNotMatch(source, new RegExp(`\\.in\\('[a-z_]+', ${list}\\)`), `${list} debe ir por tandas`)
  }
  assert.match(source, /selectInBatches\(\s*relatedIds/)
})
