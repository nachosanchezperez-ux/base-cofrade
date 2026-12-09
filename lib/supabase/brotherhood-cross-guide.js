import 'server-only'

import {
  CROSS_GUIDE_RELATION,
  chooseCrossGuidePiece,
  pickBrotherhoodLink,
  pickPieceLink,
} from '@/lib/brotherhood-cross-guide'
import { createPublicClient } from '@/lib/supabase/public'

// Carga de la foto de la Cruz de Guía (HC-CRUZ-GUIA-01). La web pública y las
// acciones del Panel usan esta misma función: lo que se edita es lo que se ve.
// Tres consultas pequeñas (piezas, vínculos y archivo), sin tocar la carga
// principal de la ficha.

const PUBLIC_RIGHTS_STATUSES = ['owned', 'authorized', 'licensed', 'public_domain']

function resolvePath(supabase, storagePath) {
  if (!storagePath || storagePath.startsWith('/') || /^https?:\/\//i.test(storagePath)) return storagePath || ''
  return supabase.storage.from('hilo-media').getPublicUrl(storagePath).data.publicUrl
}

function cleanCredit(value = '') {
  return String(value || '').replace(/^fotograf[ií]a\s*[•·:|\-]\s*/i, '').trim()
}

function fail(label, error) {
  throw new Error(`${label}: ${error?.message || String(error)}`)
}

async function loadPiece(supabase, brotherhoodId) {
  const assets = await supabase
    .from('heritage_assets')
    .select('entity_id, asset_type, is_current, display_order, public_image_path, public_image_alt, public_image_credit')
    .eq('parent_entity_id', brotherhoodId)
  if (assets.error) fail('No se pudieron consultar las piezas patrimoniales', assets.error)
  const rows = assets.data || []
  if (!rows.length) return null
  const entities = await supabase
    .from('entities')
    .select('id, name, slug, status')
    .in('id', rows.map((row) => row.entity_id))
    .eq('entity_type', 'heritage_asset')
    .eq('status', 'published')
  if (entities.error) fail('No se pudieron consultar las piezas patrimoniales', entities.error)
  const byId = new Map((entities.data || []).map((entity) => [entity.id, entity]))
  const candidates = rows
    .filter((row) => byId.has(row.entity_id))
    .map((row) => ({
      id: row.entity_id,
      name: byId.get(row.entity_id).name,
      slug: byId.get(row.entity_id).slug,
      type: row.asset_type || '',
      isCurrent: row.is_current,
      order: row.display_order || 0,
      legacyImage: row.public_image_path
        ? { path: row.public_image_path, alt: row.public_image_alt || '', credit: row.public_image_credit || '' }
        : null,
    }))
  return chooseCrossGuidePiece(candidates)
}

// Devuelve { piece, link, asset, photo }:
//   piece → pieza patrimonial de la Cruz de Guía (o null)
//   link  → fila de entity_media de la foto que se muestra (o null)
//   asset → su media_asset (o null)
//   photo → { path, alt, credit, fit } lista para pintar (o null)
export async function loadBrotherhoodCrossGuide(supabase, brotherhoodId) {
  if (!brotherhoodId) return { piece: null, link: null, asset: null, photo: null }
  const piece = await loadPiece(supabase, brotherhoodId)

  const entityIds = [brotherhoodId, piece?.id].filter(Boolean)
  const links = await supabase
    .from('entity_media')
    .select('id, entity_id, media_asset_id, relation_type, sort_order, is_cover, focus_x, focus_y, fit_mode')
    .in('entity_id', entityIds)
  if (links.error) fail('No se pudieron consultar las fotos de la Cruz de Guía', links.error)
  const all = links.data || []
  const pieceLinks = piece ? all.filter((link) => link.entity_id === piece.id) : []
  const ownLinks = all.filter((link) => link.entity_id === brotherhoodId && link.relation_type === CROSS_GUIDE_RELATION)

  const assetIds = [...new Set([...pieceLinks, ...ownLinks].map((link) => link.media_asset_id).filter(Boolean))]
  const assets = assetIds.length
    ? await supabase
        .from('media_assets')
        .select('id, storage_path, media_type, title, alt_text, author_name, rights_status')
        .in('id', assetIds)
        .eq('media_type', 'image')
        .in('rights_status', PUBLIC_RIGHTS_STATUSES)
    : { data: [], error: null }
  if (assets.error) fail('No se pudieron consultar las fotos de la Cruz de Guía', assets.error)
  const assetById = new Map((assets.data || []).filter((asset) => asset.storage_path).map((asset) => [asset.id, asset]))

  // Solo cuentan vínculos cuyo archivo se puede publicar.
  const pieceLink = pickPieceLink(pieceLinks.filter((link) => assetById.has(link.media_asset_id)))
  const ownLink = pickBrotherhoodLink(ownLinks.filter((link) => assetById.has(link.media_asset_id)))
  const link = pieceLink || ownLink || null
  const asset = link ? assetById.get(link.media_asset_id) : null

  let photo = null
  if (asset) {
    photo = {
      path: resolvePath(supabase, asset.storage_path),
      alt: asset.alt_text || asset.title || '',
      credit: cleanCredit(asset.author_name),
      fit: 'contain',
      position: link.focus_x !== null && link.focus_x !== undefined
        ? `${Number(link.focus_x)}% ${Number(link.focus_y ?? 50)}%`
        : '',
    }
  } else if (piece?.legacyImage?.path) {
    // Foto antigua guardada en la propia pieza (sin media_asset): se muestra,
    // pero su crédito solo se cambia subiendo una foto nueva.
    photo = { path: piece.legacyImage.path, alt: piece.legacyImage.alt, credit: cleanCredit(piece.legacyImage.credit), fit: 'contain', position: '' }
  }

  return {
    piece: piece ? { id: piece.id, name: piece.name, slug: piece.slug } : null,
    link,
    asset: asset || null,
    photo,
  }
}

// Web pública: solo datos publicados (RLS + filtros). Con throwOnError (dentro
// de la caché) un fallo no se guarda como «sin foto».
export async function getPublishedBrotherhoodCrossGuidePhoto(brotherhoodId, { throwOnError = false } = {}) {
  try {
    const { photo, piece } = await loadBrotherhoodCrossGuide(createPublicClient(), brotherhoodId)
    return { photo, piece }
  } catch (error) {
    if (throwOnError) throw error
    console.error('[Hilo Cofrade] Foto de la Cruz de Guía omitida temporalmente', {
      brotherhoodId,
      error: error instanceof Error ? error.message : String(error),
    })
    return { photo: null, piece: null }
  }
}
