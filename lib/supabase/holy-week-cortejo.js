import 'server-only'

import { chooseCrossGuidePiece, crossGuideCardData } from '@/lib/brotherhood-cross-guide'
import { insigniaCard, isInsigniaPiece } from '@/lib/processional-cortejo'
import { getPublishedEntityCoverMediaMap } from '@/lib/supabase/entity-media'
import { loadPublicRowsInBatches } from '@/lib/supabase/public-query-batches'

// Programa de Mano 2027 · Cruz de Guía e insignias de cada Hermandad
// (HC-CORTEJO-VISUAL-01). Mismas piezas de Patrimonio, misma foto y mismas
// reglas que la ficha (lib/brotherhood-cross-guide.js y
// lib/processional-cortejo.js): nada se copia ni se escribe aparte.
// Consultas por lotes para toda la semana; si alguna falla, el programa se
// pinta sin estos datos, nunca con datos inventados.

const PUBLIC_RIGHTS = ['owned', 'authorized', 'licensed', 'public_domain']

async function soft(ids, queryBatch, label) {
  if (!ids.length) return []
  try {
    return await loadPublicRowsInBatches(ids, queryBatch, label)
  } catch (error) {
    console.error(`[Hilo Cofrade] ${label}`, error instanceof Error ? error.message : String(error))
    return []
  }
}

function publicPath(supabase, path = '') {
  if (!path || path.startsWith('/') || /^https?:\/\//i.test(path)) return path || ''
  return supabase.storage.from('hilo-media').getPublicUrl(path).data.publicUrl
}

// Map<brotherhoodId, { cross: { photo, piece } | null, insignias: [pieza] }>
export async function loadProgrammeCortejoExtras(supabase, brotherhoodIds = []) {
  const ids = [...new Set(brotherhoodIds.filter(Boolean))]
  const result = new Map()
  if (!ids.length) return result

  const assets = await soft(ids, (batch) => supabase
    .from('heritage_assets')
    .select('entity_id, parent_entity_id, asset_type, is_current, display_order, date_from_text, materials, technique, dimensions_text, description, usage_text')
    .in('parent_entity_id', batch), 'Programa 2027: piezas de Patrimonio')
  const entities = await soft(assets.map((row) => row.entity_id), (batch) => supabase
    .from('entities')
    .select('id, name, slug')
    .eq('status', 'published')
    .eq('entity_type', 'heritage_asset')
    .in('id', batch), 'Programa 2027: fichas de Patrimonio')
  const entityById = new Map(entities.map((entity) => [entity.id, entity]))

  // Piezas como las ve la ficha (mismos nombres de campo que h.patrimonio).
  const piecesByBrotherhood = new Map()
  for (const row of assets) {
    const entity = entityById.get(row.entity_id)
    if (!entity) continue
    const piece = {
      id: entity.id,
      slug: entity.slug,
      nombre: entity.name,
      tipo: row.asset_type || '',
      fecha: row.date_from_text || '',
      materiales: row.materials || '',
      tecnica: row.technique || '',
      dimensiones: row.dimensions_text || '',
      descripcion: row.description || '',
      uso: row.usage_text || '',
      actual: row.is_current,
      orden: row.display_order || 0,
      agentes: [],
      imagen: null,
      // Para elegir la Cruz de Guía con la misma regla que la ficha.
      name: entity.name,
      type: row.asset_type || '',
      isCurrent: row.is_current,
    }
    if (!piecesByBrotherhood.has(row.parent_entity_id)) piecesByBrotherhood.set(row.parent_entity_id, [])
    piecesByBrotherhood.get(row.parent_entity_id).push(piece)
  }

  const chosen = new Map()
  const needed = []
  for (const id of ids) {
    const pieces = piecesByBrotherhood.get(id) || []
    const cross = chooseCrossGuidePiece(pieces)
    const insignias = pieces.filter(isInsigniaPiece)
    chosen.set(id, { cross, insignias })
    if (cross) needed.push(cross)
    needed.push(...insignias)
  }

  const neededIds = needed.map((piece) => piece.id)
  const [covers, interventions, ownLinks] = await Promise.all([
    neededIds.length ? getPublishedEntityCoverMediaMap(neededIds, { entityTypesById: new Map(neededIds.map((id) => [id, 'heritage_asset'])), client: supabase }) : new Map(),
    soft(neededIds, (batch) => supabase
      .from('heritage_interventions')
      .select('target_entity_id, agent_entity_id, intervention_type, phase, discipline, date_from_text')
      .eq('status', 'published')
      .in('target_entity_id', batch), 'Programa 2027: autorías de Patrimonio'),
    // Foto de la Cruz de Guía de las Hermandades sin pieza (HC-CRUZ-GUIA-01).
    soft(ids, (batch) => supabase
      .from('entity_media')
      .select('entity_id, media_asset_id, sort_order')
      .eq('relation_type', 'cross_guide')
      .in('entity_id', batch), 'Programa 2027: fotos de Cruz de Guía'),
  ])
  const agentIds = [...new Set(interventions.map((row) => row.agent_entity_id).filter(Boolean))]
  const [agents, ownAssets] = await Promise.all([
    soft(agentIds, (batch) => supabase.from('entities').select('id, name').eq('status', 'published').in('id', batch), 'Programa 2027: autores'),
    soft([...new Set(ownLinks.map((link) => link.media_asset_id))], (batch) => supabase
      .from('media_assets')
      .select('id, storage_path, alt_text, author_name')
      .eq('media_type', 'image')
      .in('rights_status', PUBLIC_RIGHTS)
      .in('id', batch), 'Programa 2027: archivos de Cruz de Guía'),
  ])
  const agentName = new Map(agents.map((agent) => [agent.id, agent.name]))
  for (const piece of needed) {
    piece.agentes = interventions
      .filter((row) => row.target_entity_id === piece.id && agentName.has(row.agent_entity_id))
      .map((row) => ({ id: row.agent_entity_id, nombre: agentName.get(row.agent_entity_id), intervencion: row.intervention_type || '', rol: row.phase || row.discipline || '', disciplina: row.discipline || '', fecha: row.date_from_text || '' }))
    const cover = covers.get(piece.id)
    if (cover?.path) piece.imagen = { src: cover.path, alt: cover.alt || piece.nombre, autor: cover.authorName || '' }
  }
  const ownAssetById = new Map(ownAssets.filter((asset) => asset.storage_path).map((asset) => [asset.id, asset]))

  for (const id of ids) {
    const { cross, insignias } = chosen.get(id)
    let photo = cross?.imagen ? { path: cross.imagen.src, alt: cross.imagen.alt, credit: cross.imagen.autor } : null
    if (!photo) {
      const link = ownLinks.filter((row) => row.entity_id === id && ownAssetById.has(row.media_asset_id)).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0]
      const asset = link ? ownAssetById.get(link.media_asset_id) : null
      if (asset) photo = { path: publicPath(supabase, asset.storage_path), alt: asset.alt_text || 'Cruz de Guía', credit: asset.author_name || '' }
    }
    const card = cross ? crossGuideCardData(cross, []) : null
    result.set(id, {
      cross: photo || (card && !card.empty) ? { photo, card: card && !card.empty ? card : null } : null,
      insignias,
      insigniaCards: insignias.map(insigniaCard),
    })
  }
  return result
}
