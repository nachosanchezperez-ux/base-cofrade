import { BACKFILL_RELATIONS, backfillLink } from '../../lib/sources/relation-target.js'
import { certifyBackfill } from '../../lib/integrity/certifier/backfill.js'
import { relationFingerprint, sha, urlKey } from './model.mjs'

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const assert = (ok, message) => { if (!ok) throw new Error(message) }
export const MAX_BATCH = 200

export function reviewCandidates(reports) {
  const candidates = [], seen = new Set()
  for (const { report, reportSha256 } of reports) {
    assert(digest(reportSha256) && report?.mode === 'proposal_only' && report.certification?.mode === 'read_only' &&
      report.certification.apply === false && Array.isArray(report.results) && Array.isArray(report.certification.decisions),
    'Informe de backfill no certificado.')
    const decisions = new Map(report.certification.decisions.map(d => [d.id, d]))
    assert(decisions.size === report.results.length && report.certification.decisions.length === report.results.length, 'Decisiones incompletas o duplicadas.')
    for (const r of report.results) {
      assert(uuid(r.id) && !seen.has(r.id), 'Relación inválida o repetida entre informes.')
      seen.add(r.id)
      const d = decisions.get(r.id)
      assert(d && ['HOLD','READY_FOR_REVIEW'].includes(d.status), 'Decisión ausente o no válida.')
      if (d.status !== 'READY_FOR_REVIEW') continue
      const e = r.evidence
      assert(r.status === 'CONFIRMED' && uuid(e?.sourceId) && digest(e?.relationHash) && digest(e?.hash) &&
        d.sourceId === e.sourceId && d.relationHash === e.relationHash && d.documentHash === e.hash &&
        r.relationHash === e.relationHash && d.kind === r.kind && Object.hasOwn(BACKFILL_RELATIONS, r.kind),
      'Propuesta y certificación no concordantes.')
      candidates.push({ id:r.id, kind:r.kind, sourceId:e.sourceId, relationHash:e.relationHash,
        documentHash:e.hash, reportSha256, sourceUrl:e.requestedUrl, left:r.left?.name, right:r.right?.name,
        reason:r.reason, reviewedAt:e.reviewedAt, result:r })
    }
  }
  assert(candidates.length <= MAX_BATCH, 'Dividir el lote: máximo 200 propuestas.')
  return candidates
}

// Aprobación separada y vinculada a las huellas exactas; READY_FOR_REVIEW no es autorización.
export function approvedItems(approval, candidates, now = Date.now()) {
  assert(approval?.version === 1 && uuid(approval.batchId) && uuid(approval.reviewerId) &&
    Number.isFinite(Date.parse(approval.approvedAt)) && Date.parse(approval.approvedAt) <= now + 300_000,
  'Aprobación editorial inválida o incompleta.')
  assert(Array.isArray(approval.approved) && approval.approved.length > 0 && approval.approved.length <= MAX_BATCH, 'No hay selección editorial aprobada.')
  const seen = new Set(), byId = new Map(candidates.map(c => [c.id,c]))
  return approval.approved.map(a => {
    const c = byId.get(a.id)
    assert(c && !seen.has(a.id), 'Relación no certificada o repetida en la aprobación.')
    seen.add(a.id)
    assert(['sourceId','relationHash','documentHash','reportSha256'].every(k => a[k] === c[k]), 'La aprobación no corresponde a la versión documental certificada.')
    assert(Number.isFinite(Date.parse(c.reviewedAt)) && Date.parse(approval.approvedAt) >= Date.parse(c.reviewedAt), 'Aprobación anterior a la evidencia.')
    return c
  })
}

export function parseInventory(ndjson) {
  const rows = [], sources = [], seen = new Set()
  for (const line of ndjson.trim().split('\n')) {
    const { section, item } = JSON.parse(line)
    assert(['relation','source'].includes(section) && uuid(item?.id) && !seen.has(section + ':' + item.id), 'Inventario inválido.')
    seen.add(section + ':' + item.id)
    ;(section === 'relation' ? rows : sources).push(item)
  }
  assert(rows.length && sources.length, 'Inventario vacío.')
  return { rows, sources }
}

// Solo las proyecciones relevantes: no depende del calendario o de usos indirectos.
export const relationSnapshot = ({ upcoming, ...r }) => r
export const sourceSnapshot = ({ id, name, url, type, publisher }) => ({ id, name, url, type, publisher })
const sorted = list => list.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function revalidateApproved({ approved, inventory, documents, approval, approvalSha256, capturedAt = Date.now() }) {
  const byId = new Map(inventory.rows.map(r => [r.id,r]))
  const sources = new Map(inventory.sources.map(s => [s.id,s]))
  const results = approved.map(c => {
    const original = c.result, doc = documents.get(urlKey(sources.get(c.sourceId)?.url))?.document
    // La fecha de captura puede renovarse; la huella, el destino y el pasaje nunca.
    const fresh = doc && Number.isFinite(Date.parse(doc.fetchedAt)) &&
      Date.parse(doc.fetchedAt) <= capturedAt + 300_000 && Date.parse(doc.fetchedAt) >= capturedAt - 600_000
    return { ...original, evidence:{...original.evidence, fetchedAt:fresh ? doc.fetchedAt : null} }
  })
  const certificate = certifyBackfill({ results, ...inventory, documents, fingerprint:relationFingerprint })
  if (certificate.held) return { ready:false, certificate }
  const items = approved.map((c,i) => {
    const r = byId.get(c.id), e = results[i].evidence
    return { id:c.id, kind:c.kind, sourceId:c.sourceId, relationHash:c.relationHash, documentHash:c.documentHash,
      reportSha256:c.reportSha256, evidence:e, reason:c.reason, contextId:r.left.id,
      payload:backfillLink(c.kind,c.id,c.sourceId,c.reason + ' — ' + e.quote.replace(/\s+/gu,' ').trim()) }
  })
  return { ready:true, certificate, plan:{ version:1, batchId:approval.batchId, reviewerId:approval.reviewerId,
    approvedAt:approval.approvedAt, approvalSha256, target:approval.target,
    items, relations:sorted(items.map(i=>relationSnapshot(byId.get(i.id)))),
    sources:sorted(inventory.sources.map(sourceSnapshot)), capturedAt:new Date(capturedAt).toISOString() } }
}
