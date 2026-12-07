// Contrato común de las cuatro relaciones del backfill. Un único destino FK
// es la forma canónica; los vínculos históricos entity_id + scope se leen también.
export const BACKFILL_RELATIONS = Object.freeze({
  brotherhood_image: { table: 'brotherhood_images', column: 'brotherhood_image_id', left: 'brotherhood_entity_id', right: 'image_entity_id' },
  brotherhood_step: { table: 'brotherhood_steps', column: 'brotherhood_step_id', left: 'brotherhood_entity_id', right: 'step_entity_id' },
  image_step: { table: 'image_steps', column: 'image_step_id', left: 'image_entity_id', right: 'step_entity_id' },
  image_authorship: { table: 'image_authorships', column: 'image_authorship_id', left: 'image_entity_id', right: 'agent_entity_id' },
})
export const relationTargetColumns = Object.values(BACKFILL_RELATIONS).map(c => c.column)
export const relationTargetScope = (kind, id) => `relation:${kind}:${id}`
export function relationTarget(link) {
  const explicit = Object.entries(BACKFILL_RELATIONS).filter(([, c]) => link[c.column] != null)
  const match = /^relation:([^:]+):([^:]+)$/.exec(link.scope || '')
  const scoped = match && Object.hasOwn(BACKFILL_RELATIONS, match[1]) ? { kind: match[1], id: match[2] } : null
  if (explicit.length > 1) return { invalid: true }
  if (explicit.length === 1) {
    const [kind, config] = explicit[0]
    const id = link[config.column]
    if (link.entity_id || (scoped && (scoped.kind !== kind || scoped.id !== id))) return { invalid: true, kind, id }
    return { kind, id, mode: 'fk' }
  }
  return scoped ? { ...scoped, mode: 'scope', invalid: !link.entity_id } : null
}
export function matchesRelationSource(link, kind, id, contextId) {
  const t = relationTarget(link)
  return !!t && !t.invalid && t.kind === kind && t.id === id
    && (t.mode === 'fk' || link.entity_id === contextId)
}
export function backfillLink(kind, id, sourceId, notes) {
  const config = Object.hasOwn(BACKFILL_RELATIONS, kind) && BACKFILL_RELATIONS[kind]
  if (!config || !id || !sourceId) throw new Error('Destino de Fuente no válido.')
  return { source_id: sourceId, [config.column]: id, scope: 'relation', notes }
}
