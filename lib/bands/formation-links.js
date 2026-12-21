const FORMATION_RELATION = 'juvenile_counterpart_of'

function rows(result) {
  if (result.error) throw new Error(result.error.message)
  return result.data || []
}

// Una relación juvenil → titular produce enlaces en los dos sentidos.
export async function loadBandFormationLinks(supabase, bandId) {
  if (!bandId) return []

  const relations = rows(await supabase
    .from('entity_relations')
    .select('source_entity_id, target_entity_id')
    .eq('relation_type', FORMATION_RELATION)
    .eq('status', 'published')
    .or(`source_entity_id.eq.${bandId},target_entity_id.eq.${bandId}`))
  const related = new Map()
  for (const { source_entity_id: source, target_entity_id: target } of relations) {
    if (source === target) continue
    if (source === bandId && target) related.set(target, 'senior')
    else if (target === bandId && source && !related.has(source)) related.set(source, 'junior')
  }
  const ids = [...related.keys()]
  if (!ids.length) return []

  const [entitiesResult, profilesResult] = await Promise.all([
    supabase.from('entities').select('id, name, slug').eq('entity_type', 'band').eq('status', 'published').in('id', ids),
    supabase.from('bands').select('entity_id').in('entity_id', ids),
  ])
  const profiles = new Set(rows(profilesResult).map(({ entity_id: id }) => id))
  return rows(entitiesResult)
    .filter(({ id, name, slug }) => related.has(id) && profiles.has(id) && name && slug)
    .map(({ id, name, slug }) => ({ name, slug, role: related.get(id) }))
    .sort((a, b) => Number(a.role === 'junior') - Number(b.role === 'junior') || a.name.localeCompare(b.name, 'es') || a.slug.localeCompare(b.slug))
}
