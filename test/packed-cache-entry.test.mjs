import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { packCacheEntry, unpackCacheEntry } from '../lib/packed-cache-entry.js'

const NEXT_LIMIT = 2 * 1024 * 1024
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('lo comprimido vuelve igual, con tildes, listas vacías y nulos', async () => {
  const value = [[{ id: 'a', title: 'Igualá de la Señá Santa Ana · «Triana»', music: [], place: null, isPast: false }], [], [{ n: 1.5 }]]
  const restored = unpackCacheEntry(await packCacheEntry(value))
  assert.equal(typeof restored.then, 'undefined', 'síncrona: la página en caché se envía entera')
  assert.deepEqual(restored, value)
})

test('una temporada con el cuádruple de actos sigue cabiendo en la caché de Next', async () => {
  // 3.600 actos de unos 2 KB, con identificadores y textos distintos.
  const acts = Array.from({ length: 3600 }, (_, i) => ({
    id: `99e4a998-611a-415f-${String(i).padStart(4, '0')}-${(i * 7919).toString(16).padStart(12, '0')}`,
    title: `Solemne Triduo ${i} de la Hermandad ${i % 410}`,
    summary: `Culto número ${i * 31} con Santa Misa, ejercicio del Triduo y Salve ante la imagen titular ${i % 1189}. `.repeat(12),
    fields: Object.fromEntries(Array.from({ length: 20 }, (_, n) => [`campo${n}`, `valor ${i * n}`])),
  }))
  assert.ok(JSON.stringify(acts).length > NEXT_LIMIT)
  assert.ok((await packCacheEntry(acts)).length < NEXT_LIMIT)
})

test('un fallo de lectura sigue sin guardarse: se comprime después de leer', () => {
  const agenda = read('lib/supabase/agenda-cofrade.js')
  const directories = read('lib/supabase/public-directory-cache.js')
  assert.match(agenda, /packCacheEntry\(await withAgendaExtraordinaryMarks\(/)
  assert.match(directories, /packCacheEntry\(await loadCrewEventDirectory\(\{ \.\.\.options, throwOnError: true \}\)\)/)
  assert.match(directories, /packCacheEntry\(await withCrewEventPhotos\(await loadCrewEventDirectory\(\{ throwOnError: true \}\)\)\)/)
})
