import { selectRowsByIds } from './query-all.js'

// Los grupos comparten proyección y política pública. Consultarlos juntos evita
// gastar un turno de la cola de Supabase por cada tipo de entidad. Los lotes de
// selectRowsByIds mantienen acotada la URL y quedan bajo el mismo límite público
// de concurrencia; no se amplía la presión sobre la base de datos.
export async function loadBrotherhoodEntityGroups(supabase, groups = []) {
  const idsByGroup = groups.map((ids) => new Set((ids || []).filter(Boolean)))
  const ids = [...new Set(idsByGroup.flatMap((group) => [...group]))]
  if (!ids.length) return groups.map(() => [])

  const result = await selectRowsByIds(ids, (batch) => supabase
    .from('entities')
    .select('id, entity_type, name, slug, summary, status')
    .in('id', batch)
    .eq('status', 'published'))

  if (result.error) {
    throw new Error(`No se pudieron consultar las entidades relacionadas de la hermandad: ${result.error.message}`)
  }

  return idsByGroup.map((group) => (result.data || []).filter((entity) => group.has(entity.id)))
}
