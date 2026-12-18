'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { normalizeCrossGuideCredit } from '@/lib/brotherhood-cross-guide'
import { imageDimension } from '@/lib/crew-photo-edit'
import { panelEditor } from '@/lib/panel/front-auth'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'
import { assertStoredImageUpload, imageUploadMetadata } from '@/lib/panel/signed-image-upload'
import { createClient } from '@/lib/supabase/server'

// Foto o cartel propio de un culto (HC-AGENDA-LAPIZ-02), cambiado desde las
// tarjetas de la Agenda con la sesión del Panel. Es la portada del culto en
// cult_media, la misma que crea el alta rápida del Panel: tiene prioridad sobre
// la foto de la imagen titular (lib/agenda-event-photo.js). La portada anterior
// pasa a la galería; nada se borra y el cambio queda en audit_log.

const BUCKET = 'hilo-media'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/i
const PUBLIC_RIGHTS = ['owned', 'authorized', 'licensed', 'public_domain']

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar la foto. Inténtalo de nuevo.'
}

const storageRoot = (cultId) => `cultos/${cultId}`

async function loadContext(supabase, cultId) {
  if (!UUID_PATTERN.test(String(cultId || ''))) throw new Error('Culto no válido.')
  const cult = await supabase.from('cults').select('id, title, cult_type, brotherhood_entity_id').eq('id', cultId).maybeSingle()
  if (cult.error) throw new Error('No se pudo cargar el culto.')
  if (!cult.data) throw new Error('El culto no existe.')
  const brotherhood = cult.data.brotherhood_entity_id
    ? (await supabase.from('entities').select('id, slug').eq('id', cult.data.brotherhood_entity_id).maybeSingle()).data
    : null
  const links = await supabase.from('cult_media').select('id, media_asset_id, role, is_cover, sort_order, fit_mode').eq('cult_id', cultId)
  if (links.error) throw new Error(`No se pudo comprobar la foto actual: ${links.error.message}`)
  const current = (links.data || []).find((link) => link.is_cover) || null
  const asset = current
    ? (await supabase.from('media_assets').select('id, storage_path, alt_text, title, author_name, rights_status').eq('id', current.media_asset_id).in('rights_status', PUBLIC_RIGHTS).maybeSingle()).data
    : null
  return { cult: cult.data, brotherhood, links: links.data || [], current, asset: asset?.storage_path ? asset : null }
}

function publicUrl(supabase, path) {
  if (!path || path.startsWith('/') || /^https?:\/\//i.test(path)) return path || ''
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

function refresh(context) {
  revalidateAgendaPhotos()
  revalidateTag('public-brotherhood-detail', { expire: 0 })
  if (context.brotherhood?.slug) revalidatePath(`/hermandades/${context.brotherhood.slug}`)
}

async function audit(supabase, auth, context, { objectType, objectId, summary, changes }) {
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: auth.user.id,
    actor_label: auth.user.name,
    action_type: 'update',
    object_type: objectType,
    object_id: objectId,
    entity_id: context.cult.brotherhood_entity_id || null,
    summary,
    changed_fields: changes,
  })
  if (error) console.error('[Hilo Cofrade] No se pudo registrar el cambio de foto del culto', error)
}

export async function loadCultPhotoAction(cultId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, String(cultId || ''))
    return {
      context: {
        canEdit: auth.canEdit,
        target: { id: context.cult.id, title: 'Culto', subtitle: context.cult.title },
        creditEditable: Boolean(context.asset),
        hero: context.asset ? {
          path: publicUrl(supabase, context.asset.storage_path),
          alt: context.asset.alt_text || context.asset.title || context.cult.title,
          credit: normalizeCrossGuideCredit(context.asset.author_name),
          fit: context.current?.fit_mode === 'contain' ? 'contain' : 'cover',
        } : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la foto del culto', error)
    return { error: message(error) }
  }
}

export async function prepareCultPhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, value(formData, 'cult_id'))
    const { extension } = imageUploadMetadata(formData, 'La foto')
    const path = `${storageRoot(context.cult.id)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la foto del culto', error)
    return { error: message(error) }
  }
}

export async function saveCultPhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  const undo = {}
  let storagePath = ''
  let assetId = null
  try {
    const context = await loadContext(supabase, value(formData, 'cult_id'))
    const { fileType, fileSize, extension } = imageUploadMetadata(formData, 'La foto')
    const path = value(formData, 'storage_path')
    const prefix = `${storageRoot(context.cult.id)}/`
    const match = (path.startsWith(prefix) ? path.slice(prefix.length) : '').match(FILE_PATTERN)
    if (!match || path.includes('..')) throw new Error('La ruta temporal de la foto no pertenece a este culto.')
    if (match[1].toLowerCase() !== extension) throw new Error('El formato de la foto no coincide con la ruta temporal.')
    storagePath = path
    await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, bucket: BUCKET, label: 'La foto' })

    const fit = value(formData, 'presentation') === 'contain' ? 'contain' : 'cover'
    const credit = normalizeCrossGuideCredit(value(formData, 'credit'))
    const alt = (value(formData, 'alt_text') || context.cult.title).slice(0, 500)
    const asset = await supabase.from('media_assets').insert({
      storage_path: storagePath,
      media_type: 'image',
      title: context.cult.title,
      alt_text: alt,
      author_name: credit || null,
      rights_status: 'authorized',
      width_px: imageDimension(value(formData, 'width')),
      height_px: imageDimension(value(formData, 'height')),
    }).select('id').single()
    if (asset.error) throw new Error(`No se pudo registrar la foto: ${asset.error.message}`)
    assetId = asset.data.id

    const previousCoverIds = context.links.filter((link) => link.is_cover).map((link) => link.id)
    if (previousCoverIds.length) {
      const demote = await supabase.from('cult_media').update({ is_cover: false, role: 'gallery' }).in('id', previousCoverIds).select('id')
      if (demote.error) throw new Error(`No se pudo pasar la foto anterior a la galería: ${demote.error.message}`)
      undo.restore = context.links.filter((link) => link.is_cover).map((link) => ({ id: link.id, role: link.role }))
    }
    const insert = await supabase.from('cult_media').insert({
      cult_id: context.cult.id,
      media_asset_id: assetId,
      role: 'cover',
      sort_order: 0,
      is_cover: true,
      focus_x: 50,
      focus_y: 50,
      fit_mode: fit,
    }).select('id').single()
    if (insert.error) throw new Error(`No se pudo vincular la foto: ${insert.error.message}`)
    undo.insertedLinkId = insert.data.id

    await audit(supabase, auth, context, {
      objectType: 'cult_media',
      objectId: insert.data.id,
      summary: `Foto del culto cambiada desde la Agenda: ${context.cult.title}`,
      changes: { source: 'front_agenda_cult_cover', cult_id: context.cult.id, media_asset_id: assetId, storage_path: storagePath, fit_mode: fit, author_name: credit || null, previous_cover_link_ids: previousCoverIds, file_type: fileType, file_size: fileSize },
    })
    try { refresh(context) } catch (error) { console.error('[Hilo Cofrade] Foto guardada, pero no se pudo revalidar toda la navegación', error) }
    return {
      saved: true,
      photo: { path: publicUrl(supabase, storagePath), alt, credit, fit },
      message: fit === 'contain'
        ? 'Cartel guardado. Se ve entero en la Agenda, por delante de la foto de la imagen.'
        : 'Foto guardada. Es la del culto en la Agenda, por delante de la foto de la imagen.',
    }
  } catch (error) {
    try {
      if (undo.insertedLinkId) await supabase.from('cult_media').delete().eq('id', undo.insertedLinkId)
      for (const link of undo.restore || []) await supabase.from('cult_media').update({ is_cover: true, role: link.role }).eq('id', link.id)
      if (assetId) await supabase.from('media_assets').delete().eq('id', assetId)
      if (storagePath) await supabase.storage.from(BUCKET).remove([storagePath])
    } catch (rollbackError) {
      console.error('[Hilo Cofrade] No se pudo deshacer del todo la foto del culto', rollbackError)
    }
    console.error('[Hilo Cofrade] No se pudo guardar la foto del culto', error)
    return { error: message(error) }
  }
}

export async function saveCultPhotoCreditAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, value(formData, 'cult_id'))
    if (!context.asset) throw new Error('Este culto no tiene una foto con crédito editable. Sube una foto nueva.')
    const credit = normalizeCrossGuideCredit(value(formData, 'credit'))
    const previous = context.asset.author_name || null
    if ((previous || '') === credit) return { saved: true, unchanged: true, message: 'El crédito no ha cambiado.' }
    const updated = await supabase.from('media_assets').update({ author_name: credit || null }).eq('id', context.asset.id).select('id')
    if (updated.error) throw new Error(`No se pudo guardar el crédito: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar esta foto.')
    await audit(supabase, auth, context, {
      objectType: 'media_asset',
      objectId: context.asset.id,
      summary: `Crédito de la foto del culto cambiado desde la Agenda: ${context.cult.title}`,
      changes: { source: 'front_agenda_cult_credit', author_name: credit || null, previous: { author_name: previous } },
    })
    try { refresh(context) } catch (error) { console.error('[Hilo Cofrade] Crédito guardado, pero no se pudo revalidar toda la navegación', error) }
    return { saved: true, credit, message: credit ? 'Crédito guardado.' : 'Crédito retirado.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar el crédito del culto', error)
    return { error: message(error) }
  }
}
