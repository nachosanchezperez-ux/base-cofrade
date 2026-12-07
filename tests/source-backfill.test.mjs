import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  mkdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  classify,
  selectBatch,
  relationFingerprint,
  inventoryAudit,
  urlKey,
} from '../scripts/source-backfill/model.mjs'
import { parseSourceDocument } from '../lib/sources/fetch-document.js'

const left = {
  id: 'a',
  name: 'Hermandad de Prueba',
  slug: 'prueba',
  status: 'published',
}
const right = {
  id: 'b',
  name: 'Virgen de Prueba',
  slug: 'virgen',
  status: 'published',
}
const r = {
  id: 'r',
  kind: 'brotherhood_image',
  role: 'titular',
  status: 'published',
  left,
  right,
  details: {},
  owners: [],
  linked: [],
  shared: ['s'],
  other_edges: [],
}
const s = {
  id: 's',
  url: 'https://example.org/historia',
  name: 'Ficha oficial',
  type: 'Web oficial',
  publisher: 'Consejo',
  uses: ['band_release_sources'],
}
const page =
  '<title>Hermandad de Prueba</title><p>El archivo de la corporación describe la situación vigente de sus titulares.</p><p>Titularidad vigente</p><p>Virgen de Prueba es titular de Hermandad de Prueba.</p>'
const document = parseSourceDocument(Buffer.from(page), 'text/html', s.url)
const obs = { sourceId: 's', official: true, requestedUrl: s.url, document }
const review = {
  sourceId: 's',
  hash: document.contentSha256,
  relationHash: relationFingerprint(r),
  quote: 'titular de Hermandad de Prueba.',
  reason: 'Ficha institucional con declaración explícita.',
  reviewedAt: '2026-12-07',
  status: 'CONFIRMED',
}

test('distingue declaración, indicios, duplicado, fuente inaccesible y ausencia comprobada', () => {
  assert.equal(classify(r, [obs]).status, 'CONFIRMED')
  for (const sentence of [
    'Virgen de Prueba. Hermandad de Prueba.',
    '¿Virgen de Prueba es titular de Hermandad de Prueba?',
    'En 1900 Virgen de Prueba es titular de Hermandad de Prueba.',
  ])
    assert.equal(
      classify(r, [{ ...obs, document: { ...document, text: sentence } }])
        .status,
      'REVIEW_REQUIRED',
    )
  assert.equal(
    classify({ ...r, details: { date_from_text: '1700' } }, [obs]).status,
    'REVIEW_REQUIRED',
  )
  assert.equal(
    classify({ ...r, linked: ['s'] }, [obs], review).status,
    'ALREADY_LINKED',
  )
  assert.equal(
    classify({ ...r, other_edges: ['paralela'] }, [obs], review).status,
    'REVIEW_REQUIRED',
  )
  assert.equal(
    classify(r, [{ error: 'HTTP 404' }]).status,
    'SOURCE_UNAVAILABLE',
  )
  assert.equal(
    classify(r, [obs], { ...review, status: 'INSUFFICIENT_EVIDENCE' }).status,
    'INSUFFICIENT_EVIDENCE',
  )
  assert.equal(
    classify(r, [obs, { error: 'HTTP 404' }], {
      ...review,
      status: 'INSUFFICIENT_EVIDENCE',
    }).status,
    'REVIEW_REQUIRED',
  )
})
test('bloquea revisiones caducadas y mantiene Calvario fuera del lote', () => {
  for (const change of [
    { hash: 'otro' },
    { quote: 'inventada' },
    { relationHash: 'otro' },
  ])
    assert.equal(
      classify(r, [obs], { ...review, ...change }).status,
      'REVIEW_REQUIRED',
    )
  const sources = new Map([['s', s]])
  const pool = Array.from({ length: 201 }, (_, i) => ({ ...r, id: String(i) }))
  pool.push({
    ...r,
    id: 'reservado',
    owners: [{ slug: 'el-calvario-sevilla' }],
  })
  for (const size of [50, 100, 200]) {
    const ids = selectBatch(pool, sources, size, ['0'])
    assert.equal(ids.length, size)
    assert.ok(!ids.includes('reservado') && !ids.includes('0'))
  }
})
test('higiene conserva usos indirectos y agrupa URL equivalentes', () => {
  const audit = inventoryAudit(
    [r],
    [s, { ...s, id: 's2', url: s.url + '/?utm_source=test', uses: [] }],
  )
  assert.deepEqual(audit.orphanIds, ['s2'])
  assert.deepEqual(audit.duplicateUrls[s.url], ['s', 's2'])
  assert.equal(urlKey('file:///etc'), null)
})
test('ejecución completa, reanudación con captura en caché y enlace sobrevenido', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hc-backfill-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const out = join(root, 'out'),
    captures = join(root, 'caps'),
    inv = join(root, 'input'),
    ids = join(root, 'ids')
  mkdirSync(captures)
  writeFileSync(ids, JSON.stringify(['r']))
  writeFileSync(join(captures, 'doc'), page)
  writeFileSync(
    join(captures, 'meta.json'),
    JSON.stringify({
      file: 'doc',
      requestedUrl: s.url,
      url: s.url,
      status: 200,
      contentType: 'text/html',
      fetchedAt: new Date().toISOString(),
    }),
  )
  function run(row, extra = []) {
    writeFileSync(
      inv,
      [
        { section: 'source', item: s },
        { section: 'relation', item: row },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n'),
    )
    execFileSync(process.execPath, [
      'scripts/source-backfill/run.mjs',
      '--out',
      out,
      '--inventory',
      inv,
      ...extra,
    ])
    return JSON.parse(readFileSync(join(out, 'report.json')))
  }
  const first = run({ ...r, parallel_count: 1 }, ['--ids', ids, '--captures', captures])
  assert.equal(first.results[0].status, 'CONFIRMED')
  assert.equal(first.certification.ready, 1)
  assert.equal(run(r).certification.held, 1) // inventario antiguo
  const resumed = run({ ...r, parallel_count: 1 })
  assert.equal(resumed.results[0].status, 'CONFIRMED')
  assert.equal(resumed.certification.ready, 1)
  const linked = run({ ...r, linked: ['s'], parallel_count: 1 })
  assert.equal(linked.results[0].status, 'ALREADY_LINKED')
  assert.equal(linked.certification.held, 1)
})
