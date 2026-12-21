import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicQueryFetch, isServerDownFailure, publicQueryFetchPolicy } from '../lib/supabase/public-fetch-core.js'

const env = (overrides = {}) => ({
  SUPABASE_PUBLIC_QUERY_TIMEOUT_MS: '10',
  SUPABASE_PUBLIC_QUERY_TOTAL_TIMEOUT_MS: '40',
  SUPABASE_PUBLIC_QUERY_RETRY_DELAY_MS: '1',
  SUPABASE_PUBLIC_QUERY_BREAKER_THRESHOLD: '3',
  SUPABASE_PUBLIC_QUERY_BREAKER_COOLDOWN_MS: '1000',
  ...overrides,
})

function clock() {
  let t = 0
  return { now: () => t, advance: (ms) => { t += ms } }
}

test('política: umbral 3 y 20 s por defecto; 0 lo desactiva', () => {
  const policy = publicQueryFetchPolicy({})
  assert.equal(policy.breakerThreshold, 3)
  assert.equal(policy.breakerCooldownMs, 20_000)
  assert.equal(publicQueryFetchPolicy({ SUPABASE_PUBLIC_QUERY_BREAKER_THRESHOLD: '0' }).breakerThreshold, 0)
})

test('solo cuentan los fallos de servidor caído', () => {
  assert.equal(isServerDownFailure({ response: new Response('', { status: 522 }) }), true)
  assert.equal(isServerDownFailure({ response: new Response('', { status: 544 }) }), true)
  assert.equal(isServerDownFailure({ response: new Response('', { status: 400 }) }), false)
  assert.equal(isServerDownFailure({ response: new Response('', { status: 200 }) }), false)
  assert.equal(isServerDownFailure({ error: Object.assign(new Error('x'), { name: 'PublicQueryTimeoutError' }) }), true)
  assert.equal(isServerDownFailure({ error: new TypeError('fetch failed') }), true)
  assert.equal(isServerDownFailure({ error: new Error('JSON inválido') }), false)
})

test('tras tres 522 seguidos, las lecturas fallan al momento sin tocar la red', async () => {
  const c = clock()
  let calls = 0
  const changes = []
  const fetch = createPublicQueryFetch(async () => { calls += 1; return new Response('', { status: 522 }) }, {
    env: env(), now: c.now, onCircuitChange: (change) => changes.push(change.state),
  })
  for (let i = 0; i < 3; i += 1) assert.equal((await fetch('https://x.supabase.co/rest/v1/a')).status, 522)
  assert.equal(fetch.breaker.state, 'open')
  await assert.rejects(fetch('https://x.supabase.co/rest/v1/a'), { name: 'PublicQueryCircuitOpenError' })
  assert.equal(calls, 3, 'la cuarta lectura no sale a la red')
  assert.deepEqual(changes, ['open'])
})

test('pasado el enfriamiento, una sola lectura sondea; si responde, se cierra', async () => {
  const c = clock()
  let down = true
  let calls = 0
  let releaseProbe
  const fetch = createPublicQueryFetch(async () => {
    calls += 1
    if (down) return new Response('', { status: 522 })
    await new Promise((resolve) => { releaseProbe = resolve })
    return new Response('[]', { status: 200 })
  }, { env: env(), now: c.now })
  for (let i = 0; i < 3; i += 1) await fetch('https://x/a')
  c.advance(1000)
  down = false
  const probe = fetch('https://x/a')
  // Mientras sondea, el resto sigue fallando al momento.
  await new Promise((resolve) => setImmediate(resolve))
  await assert.rejects(fetch('https://x/b'), { name: 'PublicQueryCircuitOpenError' })
  releaseProbe()
  assert.equal((await probe).status, 200)
  assert.equal(fetch.breaker.state, 'closed')
  assert.equal((await new Promise((resolve) => { const p = fetch('https://x/c'); setImmediate(() => releaseProbe()); resolve(p) })).status, 200)
  assert.equal(calls, 5)
})

test('si el sondeo falla, vuelve a abrirse', async () => {
  const c = clock()
  const fetch = createPublicQueryFetch(async () => new Response('', { status: 525 }), { env: env(), now: c.now })
  for (let i = 0; i < 3; i += 1) await fetch('https://x/a')
  c.advance(1000)
  assert.equal((await fetch('https://x/a')).status, 525)
  assert.equal(fetch.breaker.state, 'open')
  await assert.rejects(fetch('https://x/a'), { name: 'PublicQueryCircuitOpenError' })
})

test('un acierto entre fallos reinicia la cuenta; los errores de consulta no cuentan', async () => {
  const statuses = [522, 522, 200, 522, 522, 400, 400, 400]
  const fetch = createPublicQueryFetch(async () => new Response('', { status: statuses.shift() }), { env: env() })
  for (let i = 0; i < 8; i += 1) await fetch('https://x/a')
  assert.equal(fetch.breaker.state, 'closed')
})

test('las escrituras nunca pasan por el cortacircuitos', async () => {
  let calls = 0
  const fetch = createPublicQueryFetch(async () => { calls += 1; return new Response('', { status: 522 }) }, { env: env() })
  for (let i = 0; i < 3; i += 1) await fetch('https://x/a')
  assert.equal((await fetch('https://x/a', { method: 'POST' })).status, 522)
  assert.equal(calls, 4)
})

test('desactivado con umbral 0, todo sale a la red como antes', async () => {
  let calls = 0
  const fetch = createPublicQueryFetch(async () => { calls += 1; return new Response('', { status: 522 }) }, { env: env({ SUPABASE_PUBLIC_QUERY_BREAKER_THRESHOLD: '0' }) })
  for (let i = 0; i < 6; i += 1) await fetch('https://x/a')
  assert.equal(calls, 6)
  assert.equal(fetch.breaker.state, 'closed')
})
