import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  existsSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { resolve, join, basename } from 'node:path'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import {
  fetchSourceDocument,
  parseSourceDocument,
} from '../../lib/sources/fetch-document.js'
import { certifyBackfill } from '../../lib/integrity/certifier/backfill.js'
import {
  sha,
  urlKey,
  eligible,
  selectBatch,
  inventoryAudit,
  classify,
  relationFingerprint,
} from './model.mjs'

const options = Object.fromEntries(
  ['inventory', 'out', 'ids', 'exclude', 'size', 'captures', 'reviews'].map(
    (k) => [k, { type: 'string' }],
  ),
)
options.refresh = { type: 'boolean' }
const { values: a } = parseArgs({ options })
if (!a.out) throw Error('Falta --out DIRECTORIO.')
const start = Date.now(),
  dir = resolve(a.out),
  cache = join(dir, 'documents')
mkdirSync(cache, { recursive: true })
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
function save(p, value) {
  const tmp = p + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
  renameSync(tmp, p)
}
const sql = readFileSync(
  new URL('./inventory.sql', import.meta.url),
  'utf8',
).trim()
const input = a.inventory
  ? readFileSync(a.inventory, 'utf8')
  : execFileSync('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1'], {
      input:
        'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT row_to_json(i) FROM (\n' +
        sql +
        '\n) i;\nCOMMIT;',
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
    })
const rows = [],
  sources = new Map(),
  byId = new Map()
for (const line of input.trim().split('\n')) {
  const { section, item } = JSON.parse(line)
  const m = section === 'source' ? sources : byId
  if (!['relation', 'source'].includes(section) || m.has(item.id))
    throw Error('Inventario duplicado o ilegible.')
  m.set(item.id, item)
  if (section === 'relation') rows.push(item)
}
if (!rows.length || !sources.size) throw Error('Inventario vacío o incompleto.')
const manifest = join(dir, 'batch.json'),
  resume = existsSync(manifest)
const ids = resume
  ? json(manifest).ids
  : a.ids
    ? json(a.ids)
    : selectBatch(
        rows,
        sources,
        Number(a.size || 50),
        a.exclude ? json(a.exclude).ids : [],
      )
if (
  !Array.isArray(ids) ||
  !ids.length ||
  ids.length > 200 ||
  new Set(ids).size !== ids.length
)
  throw Error('Selección no válida.')
if (resume && a.ids && JSON.stringify(ids) !== JSON.stringify(json(a.ids)))
  throw Error('El lote tiene otros identificadores.')
if (!resume) {
  if (ids.some((id) => !byId.has(id) || !eligible(byId.get(id))))
    throw Error('La selección incluye relaciones no elegibles.')
  save(manifest, { version: 1, createdAt: new Date().toISOString(), ids })
}
const captures = new Map()
if (a.captures)
  for (const file of readdirSync(a.captures).filter((f) =>
    f.endsWith('.json'),
  )) {
    const c = json(join(a.captures, file))
    captures.set(urlKey(c.requestedUrl), c)
  }
const reviews = a.reviews ? json(a.reviews) : {},
  documents = new Map()
async function acquire(source) {
  const key = urlKey(source.url)
  if (!key) return { error: 'Falta una URL pública válida.' }
  if (documents.has(key)) return documents.get(key)
  const checkpoint = join(cache, sha(key) + '.json')
  if (!a.refresh && existsSync(checkpoint)) {
    const saved = json(checkpoint)
    if (saved.key !== key) throw Error('Checkpoint incoherente.')
    documents.set(key, saved)
    return saved
  }
  const begun = Date.now(),
    c = captures.get(key)
  let item
  try {
    let document
    if (c) {
      if (c.error) throw Error(c.error)
      if (
        !c.file ||
        c.file !== basename(c.file) ||
        !urlKey(c.url) ||
        !Number.isFinite(Date.parse(c.fetchedAt)) ||
        !(c.status >= 200 && c.status < 300)
      )
        throw Error('Captura inválida.')
      const p = join(a.captures, c.file)
      if (statSync(p).size > 2_000_000) throw Error('La captura supera 2 MB.')
      document = parseSourceDocument(
        readFileSync(p),
        c.contentType,
        c.url,
        c.fetchedAt,
      )
    } else document = await fetchSourceDocument(source.url)
    if (
      /^(just a moment|one moment, please|access denied|attention required|page not found|página no encontrada)/i.test(
        document.title,
      )
    )
      throw Error('El servidor devolvió una pantalla de bloqueo o error.')
    item = { document }
  } catch (e) {
    item = { error: e.message }
  }
  Object.assign(item, {
    key,
    requestedUrl: source.url,
    elapsedMs: c?.elapsedMs ?? Date.now() - begun,
    checkedAt: c?.fetchedAt || new Date().toISOString(),
  })
  save(checkpoint, item)
  documents.set(key, item)
  return item
}
const edgeKey = (r) => JSON.stringify([r.kind, r.left.id, r.right.id, r.role])
const parallel = new Map()
for (const r of rows)
  parallel.set(edgeKey(r), (parallel.get(edgeKey(r)) || 0) + 1)
const results = []
for (const id of ids) {
  const r = byId.get(id)
  if (!r) {
    results.push({
      id,
      status: 'REVIEW_REQUIRED',
      reason: 'La relación ha desaparecido del inventario.',
    })
    continue
  }
  const obs = []
  if (eligible(r))
    for (const sourceId of r.shared) {
      const s = sources.get(sourceId)
      if (!s) throw Error('Fuente ausente del inventario: ' + sourceId)
      obs.push({
        sourceId,
        official: /^(web|página|sitio) oficial$/i.test(s.type || ''),
        requestedUrl: s.url,
        ...(await acquire(s)),
      })
    }
  results.push({
    id,
    kind: r.kind,
    role: r.role,
    left: r.left,
    right: r.right,
    details: r.details,
    owners: r.owners,
    upcoming: r.upcoming,
    relationHash: relationFingerprint(r),
    observations: obs.map(({ document, ...o }) => ({
      ...o,
      ...(document
        ? {
            title: document.title,
            url: document.url,
            resolvedUrl: document.resolvedUrl,
            hash: document.contentSha256,
            fetchedAt: document.fetchedAt,
            truncated: document.truncated,
          }
        : {}),
    })),
    ...classify(r, obs, reviews[id], (r.parallel_count ?? parallel.get(edgeKey(r))) > 1),
  })
}
const statuses = Object.fromEntries(
  [
    'CONFIRMED',
    'REVIEW_REQUIRED',
    'INSUFFICIENT_EVIDENCE',
    'SOURCE_UNAVAILABLE',
    'ALREADY_LINKED',
  ].map((s) => [s, results.filter((r) => r.status === s).length]),
)
const accesses = results
  .flatMap((r) => r.observations || [])
  .filter((o) => urlKey(o.requestedUrl))
const report = {
  version: 1,
  mode: 'proposal_only',
  generatedAt: new Date().toISOString(),
  inventorySha256: sha(input),
  stats: {
    relations: ids.length,
    statuses,
    sourceIds: new Set(accesses.map((o) => o.sourceId)).size,
    uniqueUrls: documents.size,
    naiveLookups: accesses.length,
    avoidedLookups: accesses.length - documents.size,
    unavailableUrls: [...documents.values()].filter((o) => o.error).length,
    redirects: [...documents.values()]
      .filter(
        (o) =>
          o.document &&
          o.requestedUrl &&
          o.requestedUrl !== o.document.resolvedUrl,
      )
      .map((o) => [o.requestedUrl, o.document.resolvedUrl]),
    elapsedMs: Date.now() - start,
  },
  results,
  certification: certifyBackfill({ results, rows, sources: [...sources.values()], documents, fingerprint: relationFingerprint }),
  inventoryOrigin: a.inventory ? 'external_snapshot' : 'read_only_repeatable_read',
}
save(join(dir, 'report.json'), report)
save(join(dir, 'audit.json'), inventoryAudit(rows, [...sources.values()]))
console.log(JSON.stringify({ ...report.stats, certification: { ready: report.certification.ready, held: report.certification.held } }, null, 2))
