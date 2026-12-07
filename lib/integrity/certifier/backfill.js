import { backfillLink, BACKFILL_RELATIONS } from '../../sources/relation-target.js'
import { normalizeSourceUrl } from '../../sources/source-url.js'

function canonical(url) {
  try { return normalizeSourceUrl(url) } catch { return null }
}
const words = value => String(value ?? '').replace(/\s+/gu, ' ').trim()
const digest = value => /^[a-f0-9]{64}$/i.test(String(value ?? ''))

// No escribe ni emite SQL. La clasificación documental es previa y la
// certificación vuelve a comprobar su coherencia con la instantánea y bytes
// procesados por el mismo run. Una exportación externa no garantiza actualidad.
export function certifyBackfill({ results, rows, sources, documents, fingerprint }) {
  const relations = new Map(rows.map(r => [r.id, r]))
  const sourceIds = new Map(sources.map(s => [s.id, s]))
  const urlCount = new Map()
  for (const s of sources) {
    const key = canonical(s.url)
    if (key) urlCount.set(key, (urlCount.get(key) || 0) + 1)
  }
  const occurrences = new Map()
  for (const result of results) occurrences.set(result.id, (occurrences.get(result.id) || 0) + 1)
  const decisions = results.map(result => {
    const id = result.id
    const hold = reason => ({ id, kind: result.kind, status: 'HOLD', reason })
    if (occurrences.get(id) !== 1) return hold('Identificador repetido en el lote.')
    if (result.status !== 'CONFIRMED') return hold(result.reason || 'No confirmada editorialmente.')
    const r = relations.get(id), e = result.evidence, p = result.proposal
    if (!r || !Object.hasOwn(BACKFILL_RELATIONS, r.kind) || r.kind !== result.kind ||
      [r.status, r.left?.status, r.right?.status].some(v => v !== 'published')) return hold('Relación o extremos no publicados.')
    if ([r.left.slug, r.right.slug, ...r.owners.map(o => o.slug)].some(s => /(^|-)calvario-sevilla($|-)/.test(s))) return hold('Relación protegida.')
    if (r.linked.length || r.other_edges.length || r.parallel_count !== 1) return hold('Vínculo existente, arista paralela o comprobación global ausente.')
    if (!e || !p || !r.shared.includes(e.sourceId) ||
      !digest(e.relationHash) || e.relationHash !== fingerprint(r) || result.relationHash !== e.relationHash) return hold('Relación, Fuente compartida o huella no concordante.')
    const source = sourceIds.get(e.sourceId), url = canonical(source?.url)
    if (!url || url !== canonical(e.requestedUrl) || urlCount.get(url) !== 1) return hold('URL cambiada, ausente o equivalente a otra Fuente.')
    const doc = documents.get(url)?.document
    if (!doc || doc.truncated || !digest(e.hash) || doc.contentSha256 !== e.hash ||
      !words(e.quote) || !words(doc.text).includes(words(e.quote)) ||
      !Number.isFinite(Date.parse(e.fetchedAt)) || !Number.isFinite(Date.parse(e.reviewedAt)) ||
      doc.fetchedAt !== e.fetchedAt || canonical(doc.url) !== canonical(e.url)) return hold('Original, pasaje, fecha o versión no concordante.')
    const payload = backfillLink(r.kind, id, e.sourceId, result.reason + ' — ' + words(e.quote))
    if (Object.keys(p).length !== Object.keys(payload).length ||
      Object.entries(payload).some(([k,v]) => p[k] !== v) || !words(p.notes)) return hold('Propuesta fuera del contrato de destino único.')
    return { id, kind: r.kind, status: 'READY_FOR_REVIEW', sourceId: e.sourceId, relationHash: e.relationHash, documentHash: e.hash }
  })
  return {
    mode: 'read_only', apply: false,
    ready: decisions.filter(d => d.status === 'READY_FOR_REVIEW').length,
    held: decisions.filter(d => d.status === 'HOLD').length,
    decisions,
  }
}
