// Lectura y diagnóstico. El modo público no permite distinguir destino ausente
// de destino oculto: los casos no verificables se reservan a lectura completa.
import { BACKFILL_RELATIONS, relationTarget, matchesRelationSource } from '../../sources/relation-target.js'
import { normalizeSourceUrl } from '../../sources/source-url.js'
const key = (kind, id) => JSON.stringify([kind, id])
function canonical(url) {
  try { return normalizeSourceUrl(url) } catch { return null }
}
export function relationSourceIssues(cx) {
  const relations = new Map()
  for (const [kind, c] of Object.entries(BACKFILL_RELATIONS)) {
    for (const row of cx.rows(c.table)) relations.set(key(kind, row.id), { ...row, kind, config: c })
  }
  const sources = new Map(cx.rows('sources').map(s => [s.id, s]))
  const entities = new Map(cx.rows('entities').map(e => [e.id, e]))
  const observed = new Map(), issues = []
  let inspected = 0
  for (const link of cx.rows('source_links')) {
    const target = relationTarget(link)
    if (!target?.id) continue
    const relation = relations.get(key(target.kind, target.id))
    const inScope = cx.scope.has(target.id, ['direct']) || (relation &&
      [relation[relation.config.left], relation[relation.config.right]].some(id => cx.scope.has(id, ['direct'])))
    if (!inScope) continue
    if (!relation && cx.mode !== 'full') continue
    inspected++
    const label = relation ? [cx.name(relation[relation.config.left]), cx.name(relation[relation.config.right])].join(' → ') : target.id
    const issue = reason => issues.push({ entityType: 'relation', entityId: target.id, entityName: label, related: [link.id], reason })
    if (!relation || !matchesRelationSource(link, target.kind, target.id, relation[relation.config.left])) {
      issue('Vínculo de Fuente sin destino coherente (FK o contexto scope).')
      continue
    }
    if (!sources.has(link.source_id)) {
      if (cx.mode === 'full') issue('No se encontró la Fuente vinculada.')
      continue
    }
    const source = sources.get(link.source_id)
    const k = JSON.stringify([target.kind, target.id, canonical(source.url) || source.id])
    if (observed.has(k)) issue('Fuente duplicada para la misma relación (identidad o URL canónica, incluso entre FK y scope).')
    else observed.set(k, link.id)
    if (cx.mode === 'full' && relation.status === 'published' &&
      [relation[relation.config.left], relation[relation.config.right]].some(id => entities.get(id)?.status !== 'published')) issue('Relación publicada con extremo no publicado: revisar visibilidad antes de certificar.')
  }
  return { issues, inspected }
}
