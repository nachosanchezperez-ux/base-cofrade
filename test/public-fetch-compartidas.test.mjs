import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicQueryFetch } from '../lib/supabase/public-fetch-core.js'

const URL_A = 'https://prueba.supabase.co/rest/v1/outings?select=id'
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
function server({ ms = 5, respond = (n) => new Response(JSON.stringify({ n })) } = {}) {
  const calls = []
  return { calls, fetch: async (url, init) => { calls.push([String(url), init]); const n = calls.length; await wait(ms); return respond(n) } }
}
// Ocupa los dos turnos para que lo siguiente espere en la cola.
const occupy = (read) => [read('https://prueba.supabase.co/x1'), read('https://prueba.supabase.co/x2')]

test('veinte lecturas iguales en espera salen una sola vez y todas reciben su copia', async () => {
  const s = server()
  const read = createPublicQueryFetch(s.fetch, { env: {} })
  const busy = occupy(read)
  const bodies = await Promise.all(Array.from({ length: 20 }, async () => (await read(URL_A, { headers: { apikey: 'k' } })).json()))
  await Promise.all(busy)
  assert.equal(s.calls.filter(([url]) => url === URL_A).length, 1)
  assert.deepEqual(new Set(bodies.map((body) => body.n)).size, 1)
})

test('una lectura que ya ha salido no se comparte: quien llega después lee de nuevo', async () => {
  const s = server({ ms: 15 })
  const read = createPublicQueryFetch(s.fetch, { env: {} })
  const first = read(URL_A)
  await wait(5)
  const second = read(URL_A)
  assert.notEqual((await (await first).json()).n, (await (await second).json()).n)
})

test('no se mezclan direcciones, credenciales, métodos ni lecturas cancelables', async () => {
  const s = server()
  const read = createPublicQueryFetch(s.fetch, { env: {} })
  const busy = occupy(read)
  await Promise.all([
    read(URL_A, { headers: { authorization: 'Bearer a' } }),
    read(URL_A, { headers: { authorization: 'Bearer b' } }),
    read(URL_A, { headers: { range: '0-9' } }),
    read(`${URL_A}&id=eq.1`),
    read(URL_A, { method: 'HEAD' }),
    read(URL_A, { signal: new AbortController().signal }),
    read(URL_A, { signal: new AbortController().signal }),
    read(URL_A, { method: 'POST', body: '{}' }),
    read(URL_A, { method: 'POST', body: '{}' }),
    ...busy,
  ])
  assert.equal(s.calls.length, 11)
})

test('un fallo compartido llega a todas, cuenta una vez y no queda guardado', async () => {
  let down = true
  const states = []
  const s = server({ respond: () => { if (down) throw new TypeError('fetch failed'); return new Response('{}') } })
  const read = createPublicQueryFetch(s.fetch, { env: {}, onCircuitChange: ({ state }) => states.push(state) })
  const busy = [read('https://prueba.supabase.co/x1', { method: 'POST' }), read('https://prueba.supabase.co/x2', { method: 'POST' })]
  const results = await Promise.allSettled([...Array.from({ length: 10 }, () => read(URL_A)), ...busy])
  assert.ok(results.every((result) => result.status === 'rejected'))
  assert.deepEqual(states, [], 'diez esperas de la misma lectura no abren el cortacircuitos')
  down = false
  assert.equal((await read(URL_A)).status, 200)
})
