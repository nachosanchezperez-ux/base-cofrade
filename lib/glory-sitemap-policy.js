import { brotherhoodFichaFeaturedOuting } from './brotherhood-featured-outing.js'

// Misma regla que la redirección de /procesiones-de-gloria/[slug]: la salida que
// destaca la ficha de la Hermandad no tiene página propia.
export function gloryOutingsWithOwnPage(outings = [], { rows = [], brotherhoods = [], today = '' } = {}) {
  const salidasById = new Map(brotherhoods.map((row) => [row.entity_id, []]))
  for (const row of rows) {
    salidasById.get(row.brotherhood_entity_id)?.push({
      id: row.id, tipo: row.outing_type, fecha: row.outing_date || '', estado: row.event_status,
    })
  }
  const redirected = new Set(brotherhoods
    .map((row) => brotherhoodFichaFeaturedOuting({ tipos: row.brotherhood_types || [], salidas: salidasById.get(row.entity_id) }, today)?.id)
    .filter(Boolean))
  return outings.filter((outing) => !redirected.has(outing.id))
}
