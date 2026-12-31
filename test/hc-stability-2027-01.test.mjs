import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'

register('../scripts/structured-ingest/next-alias-hooks.mjs', import.meta.url)

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://prueba.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'clave-publica-de-prueba'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const requests = []
let respond = () => []
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? String(input))
  requests.push(url)
  const answer = respond(url)
  const { status = 200, body } = Array.isArray(answer) ? { body: answer } : answer
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

const { getPublishedBrotherhoodCrestPathMap } = await import('../lib/supabase/brotherhood-public-authority.js')
const uuid = (n) => `b0000000-0000-4000-8000-${String(n).padStart(12, '0')}`

test('los escudos de 72 Hermandades se leen en una consulta, no en 144', async () => {
  requests.length = 0
  const ids = Array.from({ length: 72 }, (_, i) => uuid(i + 1))
  respond = () => ids.slice(0, 71).map((id) => ({ entity_id: id, crest_path: `/escudos/${id}.png` }))
  const crests = await getPublishedBrotherhoodCrestPathMap(ids)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].pathname, '/rest/v1/brotherhoods')
  assert.equal(crests.get(ids[0]), `/escudos/${ids[0]}.png`)
  assert.equal(crests.get(ids[71]), undefined, 'sin escudo, quien llama usa su respaldo')
})

test('por encima de 75 se reparte en lotes y sin Hermandades no se lee nada', async () => {
  requests.length = 0
  respond = () => []
  await getPublishedBrotherhoodCrestPathMap(Array.from({ length: 160 }, (_, i) => uuid(i + 1)))
  assert.equal(requests.length, 3)
  requests.length = 0
  assert.equal((await getPublishedBrotherhoodCrestPathMap([])).size, 0)
  assert.equal(requests.length, 0)
})

test('si la lectura falla se avisa y la noticia sigue saliendo, sin escudo', async (t) => {
  const log = t.mock.method(console, 'error', () => {})
  respond = () => ({ status: 400, body: { message: 'fallo de prueba' } })
  assert.equal((await getPublishedBrotherhoodCrestPathMap([uuid(1)])).size, 0)
  assert.equal(log.mock.callCount(), 1)
})

test('El Hilo se mueve no vuelve a pedir los escudos de uno en uno', () => {
  const source = read('lib/supabase/hilo-movements.js')
  assert.match(source, /getPublishedBrotherhoodCrestPathMap\(roots\.map/)
  assert.doesNotMatch(source, /getPublishedBrotherhoodCrestPath\(/)
})

test('el directorio general se guarda por partes para caber en la caché', () => {
  const cache = read('lib/supabase/public-directory-cache.js')
  assert.match(cache, /PUBLIC_ENTITY_DIRECTORY_PARTS\.map\(\(part\) => getCachedPublicEntityDirectoryPart\(part\)\)/)
  assert.match(cache, /loadPublicEntityDirectoryPart\(part, \{ throwOnError: true \}\)/)
  assert.match(read('lib/supabase/public-entity-directory.js'), /PUBLIC_ENTITY_DIRECTORY_PARTS = \['brotherhood', 'image', 'step', 'band'\]/)
})
