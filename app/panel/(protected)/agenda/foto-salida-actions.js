'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { panelEditor } from '@/lib/panel/front-auth'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'
import { assertStoredImageUpload, imageUploadMetadata } from '@/lib/panel/signed-image-upload'
import { createClient } from '@/lib/supabase/server'

// Foto de una salida (procesión, rosario, traslado, romería, extraordinaria)
// cambiada desde la web con la sesión del Panel abierta (#salidas-foto-front):
// portada, Agenda, Glorias, Extraordinarias y ficha de la Hermandad.
//
// Misma foto que guardan las pantallas de salidas del Panel (outings.hero_image_*)
// y misma subida firmada directa. Diferencias deliberadas: sin redirecciones
// (aviso si la sesión caducó) y la foto anterior NO se borra del
// almacenamiento: queda registrada en la auditoría para poder recuperarla.

const BUCKET = 'hilo-media'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/i

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar la foto. Inténtalo de nuevo.'
}

async function loadOuting(supabase, outingId) {
  if (!UUID_PATTERN.test(String(outingId || ''))) throw new Error('Salida no válida.')
  const outing = await supabase
    .from('outings')
    .select('id, slug, title, outing_type, status, brotherhood_entity_id, hero_image_path, hero_image_alt, hero_image_credit, hero_image_fit')
    .eq('id', outingId)
    .maybeSingle()
  if (outing.error) throw new Error('No se pudo cargar la salida.')
  if (!outing.data) throw new Error('La salida no existe.')
  // Una salida extraordinaria puede no tener ficha de Hermandad.
  const brotherhood = outing.data.brotherhood_entity_id
    ? (await supabase.from('entities').select('id, name, slug').eq('id', outing.data.brotherhood_entity_id).maybeSingle()).data
    : null
  return { outing: outing.data, brotherhood }
}

function storageRoot(outingId) {
  return `salidas/${outingId}`
}

export async function loadOutingPhotoAction(outingId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { outing, brotherhood } = await loadOuting(supabase, String(outingId || ''))
    return {
      context: {
        canEdit: auth.canEdit,
        outing: { id: outing.id, title: outing.title || outing.outing_type || 'Salida', brotherhoodName: brotherhood?.name || '' },
        hero: outing.hero_image_path
          ? { path: outing.hero_image_path, alt: outing.hero_image_alt || '', credit: outing.hero_image_credit || '', fit: outing.hero_image_fit === 'contain' ? 'contain' : 'cover' }
          : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la foto de la salida', error)
    return { error: message(error) }
  }
}

export async function prepareOutingPhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { outing } = await loadOuting(supabase, value(formData, 'outing_id'))
    const { extension } = imageUploadMetadata(formData, 'La foto de la salida')
    const path = `${storageRoot(outing.id)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la foto de la salida', error)
    return { error: message(error) }
  }
}

function refresh({ outing, brotherhood }) {
  // Agenda completa, sus periodos, rosarios y portada (etiquetas compartidas).
  revalidateAgendaPhotos()
  revalidatePath('/')
  revalidatePath('/extraordinarias')
  revalidatePath('/procesiones-de-gloria')
  if (outing.slug) revalidatePath(`/extraordinarias/${outing.slug}`)
  if (brotherhood?.slug) {
    revalidateTag('public-brotherhood-detail', { expire: 0 })
    revalidatePath(`/hermandades/${brotherhood.slug}`)
  }
  revalidatePath('/panel')
  if (brotherhood?.id) revalidatePath(`/panel/hermandades/${brotherhood.id}/salidas`)
  revalidatePath(`/panel/extraordinarias/${outing.id}`)
}

export async function saveOutingPhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  let cleanupPath = ''
  try {
    const { outing, brotherhood } = await loadOuting(supabase, value(formData, 'outing_id'))
    const { fileType, fileSize, extension } = imageUploadMetadata(formData, 'La foto de la salida')
    const storagePath = value(formData, 'storage_path')
    const prefix = `${storageRoot(outing.id)}/`
    const fileName = storagePath.startsWith(prefix) ? storagePath.slice(prefix.length) : ''
    const match = fileName.match(FILE_PATTERN)
    if (!match || storagePath.includes('..')) throw new Error('La ruta temporal de la imagen no pertenece a esta salida.')
    if (match[1].toLowerCase() !== extension) throw new Error('El formato de la imagen no coincide con la ruta temporal.')
    cleanupPath = storagePath
    await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, bucket: BUCKET, label: 'La foto de la salida' })

    const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl
    if (!publicUrl) throw new Error('No se pudo resolver la dirección pública de la imagen.')
    const title = outing.title || outing.outing_type || 'Salida'
    const payload = {
      hero_image_path: publicUrl,
      hero_image_alt: (value(formData, 'alt_text') || (brotherhood?.name ? `${title} · ${brotherhood.name}` : title)).slice(0, 500),
      hero_image_credit: value(formData, 'credit').replace(/^fotograf(?:í|i)a\s*(?:[·•:|/–—-]\s*)?/i, '').slice(0, 200) || null,
      // Cartel: se ve entero en la Agenda (lib/agenda-event-photo.js).
      hero_image_fit: value(formData, 'presentation') === 'contain' ? 'contain' : 'cover',
    }
    const updated = await supabase.from('outings').update(payload).eq('id', outing.id).select('id')
    if (updated.error) throw new Error(`No se pudo guardar la foto: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar esta salida.')
    cleanupPath = ''

    const { error: auditError } = await supabase.from('audit_log').insert({
      actor_user_id: auth.user.id,
      actor_label: auth.user.name,
      action_type: 'update',
      object_type: 'outing',
      object_id: outing.id,
      entity_id: brotherhood?.id || null,
      summary: `Foto de salida cambiada desde la web: ${title}`,
      changed_fields: {
        ...payload,
        source: 'front_outing_photo',
        // La anterior se conserva en el almacenamiento para poder recuperarla.
        previous: { path: outing.hero_image_path || null, alt: outing.hero_image_alt || null, credit: outing.hero_image_credit || null, fit: outing.hero_image_fit || null },
        file_type: fileType,
        file_size: fileSize,
        upload_mode: 'signed_direct',
      },
    })
    if (auditError) console.error('[Hilo Cofrade] No se pudo registrar la foto de la salida', auditError)

    try { refresh({ outing, brotherhood }) } catch (error) { console.error('[Hilo Cofrade] Foto guardada, pero no se pudo revalidar toda la navegación', error) }
    return {
      saved: true,
      photo: { path: publicUrl, alt: payload.hero_image_alt, credit: payload.hero_image_credit || '', fit: payload.hero_image_fit },
      message: 'Foto guardada en la salida.',
    }
  } catch (error) {
    if (cleanupPath) await supabase.storage.from(BUCKET).remove([cleanupPath])
    console.error('[Hilo Cofrade] No se pudo guardar la foto de la salida', error)
    return { error: message(error) }
  }
}
