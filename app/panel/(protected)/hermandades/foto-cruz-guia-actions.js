'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import {
  CROSS_GUIDE_PREVIOUS_RELATION,
  CROSS_GUIDE_RELATION,
  crossGuideStorageRoot,
  defaultCrossGuideAlt,
  normalizeCrossGuideCredit,
} from '@/lib/brotherhood-cross-guide'
import { imageDimension, planCoverLink } from '@/lib/crew-photo-edit'
import { panelEditor } from '@/lib/panel/front-auth'
import { assertStoredImageUpload, imageUploadMetadata } from '@/lib/panel/signed-image-upload'
import { loadBrotherhoodCrossGuide } from '@/lib/supabase/brotherhood-cross-guide'
import { createClient } from '@/lib/supabase/server'

// Foto de la Cruz de Guía cambiada desde el cortejo de la ficha pública con la
// sesión del Panel abierta (HC-CRUZ-GUIA-01). Misma subida firmada que la
// túnica y las salidas, pero guardada como el resto de fotos de fichas:
// un media_asset (con su crédito en author_name) y su vínculo en entity_media
// (ver lib/brotherhood-cross-guide.js para saber a qué ficha se vincula).
// Nada se borra: la foto anterior queda en la galería de la pieza o como
// 'cross_guide_previous' en la Hermandad, y el cambio queda en audit_log.

const BUCKET = 'hilo-media'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/i

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar la foto. Inténtalo de nuevo.'
}

async function loadBrotherhood(supabase, brotherhoodId) {
  if (!UUID_PATTERN.test(String(brotherhoodId || ''))) throw new Error('Hermandad no válida.')
  const result = await supabase
    .from('entities')
    .select('id, name, slug, status')
    .eq('id', brotherhoodId)
    .eq('entity_type', 'brotherhood')
    .maybeSingle()
  if (result.error) throw new Error('No se pudo cargar la Hermandad.')
  if (!result.data) throw new Error('La Hermandad no existe.')
  return result.data
}

async function loadContext(supabase, brotherhoodId) {
  const brotherhood = await loadBrotherhood(supabase, brotherhoodId)
  const crossGuide = await loadBrotherhoodCrossGuide(supabase, brotherhood.id)
  return { brotherhood, ...crossGuide }
}

function refresh(brotherhood) {
  revalidateTag('public-brotherhood-detail', { expire: 0 })
  revalidatePath('/hermandades')
  if (brotherhood.slug) revalidatePath(`/hermandades/${brotherhood.slug}`)
  revalidatePath(`/panel/hermandades/${brotherhood.id}`)
  revalidatePath(`/panel/hermandades/${brotherhood.id}/multimedia`)
}

async function audit(supabase, auth, brotherhood, { objectType, objectId, summary, changes }) {
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: auth.user.id,
    actor_label: auth.user.name,
    action_type: 'update',
    object_type: objectType,
    object_id: objectId,
    entity_id: brotherhood.id,
    summary,
    changed_fields: changes,
  })
  if (error) console.error('[Hilo Cofrade] No se pudo registrar el cambio de la Cruz de Guía', error)
}

export async function loadCrossGuidePhotoAction(brotherhoodId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { brotherhood, piece, asset, photo } = await loadContext(supabase, String(brotherhoodId || ''))
    return {
      context: {
        canEdit: auth.canEdit,
        target: {
          id: brotherhood.id,
          title: 'Cruz de Guía',
          subtitle: brotherhood.name,
          piece: piece ? { name: piece.name } : null,
        },
        // Solo se puede cambiar el crédito de una foto guardada como media_asset.
        creditEditable: Boolean(asset),
        hero: photo ? { path: photo.path, alt: photo.alt, credit: photo.credit, fit: 'contain' } : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la foto de la Cruz de Guía', error)
    return { error: message(error) }
  }
}

export async function prepareCrossGuidePhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const brotherhood = await loadBrotherhood(supabase, value(formData, 'brotherhood_id'))
    const { extension } = imageUploadMetadata(formData, 'La foto de la Cruz de Guía')
    const path = `${crossGuideStorageRoot(brotherhood.id)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la foto de la Cruz de Guía', error)
    return { error: message(error) }
  }
}

// Portada de la pieza patrimonial: la anterior pasa a su galería.
async function linkToPiece(supabase, pieceId, assetId, undo) {
  const current = await supabase
    .from('entity_media')
    .select('id, media_asset_id, relation_type, is_cover')
    .eq('entity_id', pieceId)
  if (current.error) throw new Error(`No se pudo comprobar la foto actual de la pieza: ${current.error.message}`)
  const plan = planCoverLink(current.data || [], { mediaAssetId: assetId })
  if (plan.previousCoverIds.length) {
    const demote = await supabase.from('entity_media').update({ is_cover: false }).in('id', plan.previousCoverIds).select('id')
    if (demote.error) throw new Error(`No se pudo pasar la foto anterior a la galería: ${demote.error.message}`)
    undo.restoreCoverIds = plan.previousCoverIds
  }
  const insert = await supabase
    .from('entity_media')
    .insert({ entity_id: pieceId, media_asset_id: assetId, relation_type: 'cover', sort_order: 0, is_cover: true, fit_mode: 'contain', notes: 'Cruz de Guía · desde el cortejo de la ficha' })
    .select('id')
    .single()
  if (insert.error) throw new Error(`No se pudo vincular la foto a la pieza: ${insert.error.message}`)
  undo.insertedLinkId = insert.data.id
  return { linkId: insert.data.id, previous: plan.previousCoverIds }
}

// Sin pieza: vínculo propio en la Hermandad, nunca como portada.
async function linkToBrotherhood(supabase, brotherhoodId, assetId, undo) {
  const current = await supabase
    .from('entity_media')
    .select('id')
    .eq('entity_id', brotherhoodId)
    .eq('relation_type', CROSS_GUIDE_RELATION)
  if (current.error) throw new Error(`No se pudo comprobar la foto actual: ${current.error.message}`)
  const previous = (current.data || []).map((link) => link.id)
  if (previous.length) {
    const archive = await supabase.from('entity_media').update({ relation_type: CROSS_GUIDE_PREVIOUS_RELATION }).in('id', previous).select('id')
    if (archive.error) throw new Error(`No se pudo conservar la foto anterior: ${archive.error.message}`)
    undo.restoreRelationIds = previous
  }
  const insert = await supabase
    .from('entity_media')
    .insert({ entity_id: brotherhoodId, media_asset_id: assetId, relation_type: CROSS_GUIDE_RELATION, sort_order: 0, is_cover: false, fit_mode: 'contain', notes: 'Cruz de Guía · desde el cortejo de la ficha' })
    .select('id')
    .single()
  if (insert.error) throw new Error(`No se pudo vincular la foto: ${insert.error.message}`)
  undo.insertedLinkId = insert.data.id
  return { linkId: insert.data.id, previous }
}

async function rollback(supabase, undo, { assetId, storagePath }) {
  try {
    if (undo.insertedLinkId) await supabase.from('entity_media').delete().eq('id', undo.insertedLinkId)
    if (undo.restoreCoverIds?.length) await supabase.from('entity_media').update({ is_cover: true }).in('id', undo.restoreCoverIds)
    if (undo.restoreRelationIds?.length) await supabase.from('entity_media').update({ relation_type: CROSS_GUIDE_RELATION }).in('id', undo.restoreRelationIds)
    if (assetId) await supabase.from('media_assets').delete().eq('id', assetId)
    if (storagePath) await supabase.storage.from(BUCKET).remove([storagePath])
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo deshacer del todo la foto de la Cruz de Guía', error)
  }
}

export async function saveCrossGuidePhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  const undo = {}
  let storagePath = ''
  let assetId = null
  try {
    const { brotherhood, piece } = await loadContext(supabase, value(formData, 'brotherhood_id'))
    const { fileType, fileSize, extension } = imageUploadMetadata(formData, 'La foto de la Cruz de Guía')
    const path = value(formData, 'storage_path')
    const prefix = `${crossGuideStorageRoot(brotherhood.id)}/`
    const fileName = path.startsWith(prefix) ? path.slice(prefix.length) : ''
    const match = fileName.match(FILE_PATTERN)
    if (!match || path.includes('..')) throw new Error('La ruta temporal de la foto no pertenece a esta Cruz de Guía.')
    if (match[1].toLowerCase() !== extension) throw new Error('El formato de la foto no coincide con la ruta temporal.')
    storagePath = path
    await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, bucket: BUCKET, label: 'La foto de la Cruz de Guía' })

    const credit = normalizeCrossGuideCredit(value(formData, 'credit'))
    const alt = (value(formData, 'alt_text') || defaultCrossGuideAlt(brotherhood.name)).slice(0, 500)
    const asset = await supabase
      .from('media_assets')
      .insert({
        storage_path: storagePath,
        media_type: 'image',
        title: piece?.name || defaultCrossGuideAlt(brotherhood.name),
        alt_text: alt,
        author_name: credit || null,
        // Subida rápida desde la web: material propio o autorizado, como en las igualás.
        rights_status: 'authorized',
        width_px: imageDimension(value(formData, 'width')),
        height_px: imageDimension(value(formData, 'height')),
      })
      .select('id')
      .single()
    if (asset.error) throw new Error(`No se pudo registrar la foto: ${asset.error.message}`)
    assetId = asset.data.id

    const linked = piece
      ? await linkToPiece(supabase, piece.id, assetId, undo)
      : await linkToBrotherhood(supabase, brotherhood.id, assetId, undo)

    await audit(supabase, auth, brotherhood, {
      objectType: 'entity_media',
      objectId: linked.linkId,
      summary: piece
        ? `Foto de la Cruz de Guía cambiada desde la web (pieza: ${piece.name})`
        : `Foto de la Cruz de Guía cambiada desde la web: ${brotherhood.name}`,
      changes: {
        source: 'front_cross_guide_photo',
        media_asset_id: assetId,
        storage_path: storagePath,
        author_name: credit || null,
        target: piece ? { kind: 'heritage_asset', entity_id: piece.id } : { kind: 'brotherhood', entity_id: brotherhood.id, relation_type: CROSS_GUIDE_RELATION },
        // La foto anterior sigue vinculada (galería de la pieza o 'cross_guide_previous').
        previous_link_ids: linked.previous,
        file_type: fileType,
        file_size: fileSize,
        upload_mode: 'signed_direct',
      },
    })

    try { refresh(brotherhood) } catch (error) { console.error('[Hilo Cofrade] Foto guardada, pero no se pudo revalidar toda la navegación', error) }
    return {
      saved: true,
      photo: { path: supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl, alt, credit, fit: 'contain' },
      message: piece ? 'Foto guardada en la Cruz de Guía y en su pieza de Patrimonio.' : 'Foto guardada en la Cruz de Guía.',
    }
  } catch (error) {
    await rollback(supabase, undo, { assetId, storagePath })
    console.error('[Hilo Cofrade] No se pudo guardar la foto de la Cruz de Guía', error)
    return { error: message(error) }
  }
}

// Crédito de la foto actual, sin volver a subirla. Se cambia en su media_asset:
// la misma foto lleva el mismo crédito en el cortejo y en Patrimonio.
export async function saveCrossGuideCreditAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { brotherhood, asset } = await loadContext(supabase, value(formData, 'brotherhood_id'))
    if (!asset) throw new Error('Esta Cruz de Guía no tiene una foto con crédito editable. Sube una foto nueva.')
    const credit = normalizeCrossGuideCredit(value(formData, 'credit'))
    const previous = asset.author_name || null
    if ((previous || '') === credit) return { saved: true, unchanged: true, photo: null, message: 'El crédito no ha cambiado.' }
    const updated = await supabase.from('media_assets').update({ author_name: credit || null }).eq('id', asset.id).select('id')
    if (updated.error) throw new Error(`No se pudo guardar el crédito: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar esta foto.')

    await audit(supabase, auth, brotherhood, {
      objectType: 'media_asset',
      objectId: asset.id,
      summary: `Crédito de la foto de la Cruz de Guía cambiado desde la web: ${brotherhood.name}`,
      changes: { source: 'front_cross_guide_credit', author_name: credit || null, previous: { author_name: previous } },
    })
    try { refresh(brotherhood) } catch (error) { console.error('[Hilo Cofrade] Crédito guardado, pero no se pudo revalidar toda la navegación', error) }
    return { saved: true, credit, photo: null, message: credit ? 'Crédito guardado.' : 'Crédito retirado.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar el crédito de la Cruz de Guía', error)
    return { error: message(error) }
  }
}
