'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import {
  assertCrestStoragePath,
  crestStorageRoot,
  crestUploadMetadata,
  defaultCrestAlt,
  unsafeSvgReason,
} from '@/lib/brotherhood-crest-upload'
import { panelEditor } from '@/lib/panel/front-auth'
import { assertStoredImageUpload } from '@/lib/panel/signed-image-upload'
import { resolveHiloMediaReference } from '@/lib/supabase/hilo-media-paths'
import { createClient } from '@/lib/supabase/server'

// Escudo de la Hermandad cambiado desde la cabecera de su ficha pública con la
// sesión del Panel abierta (#escudos-front).
//
// Guarda lo mismo que el editor de escudos del Panel (brotherhoods.crest_path
// con la URL pública, carpeta hermandades/{id}/escudo/, PNG, WEBP o SVG
// validado), pero con subida firmada directa desde el móvil, sin redirecciones
// y sin borrar el escudo anterior del almacenamiento: queda en la auditoría
// para poder recuperarlo.

const BUCKET = 'hilo-media'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar el escudo. Inténtalo de nuevo.'
}

function metadata(formData) {
  return crestUploadMetadata({
    fileName: value(formData, 'file_name'),
    fileType: value(formData, 'file_type'),
    fileSize: value(formData, 'file_size'),
  })
}

async function loadBrotherhood(supabase, brotherhoodId) {
  if (!UUID_PATTERN.test(String(brotherhoodId || ''))) throw new Error('Hermandad no válida.')
  const entity = await supabase
    .from('entities')
    .select('id, name, slug, status')
    .eq('id', brotherhoodId)
    .eq('entity_type', 'brotherhood')
    .neq('status', 'archived')
    .maybeSingle()
  if (entity.error) throw new Error('No se pudo cargar la Hermandad.')
  if (!entity.data) throw new Error('La Hermandad no existe o está archivada.')
  const brotherhood = await supabase
    .from('brotherhoods')
    .select('popular_name, crest_path')
    .eq('entity_id', brotherhoodId)
    .maybeSingle()
  if (brotherhood.error) throw new Error('No se pudo comprobar el escudo actual.')
  if (!brotherhood.data) throw new Error('No existe la ficha de la Hermandad.')
  return {
    id: entity.data.id,
    slug: entity.data.slug,
    status: entity.data.status,
    name: brotherhood.data.popular_name || entity.data.name,
    crestPath: brotherhood.data.crest_path || '',
  }
}

export async function loadCrestPhotoAction(brotherhoodId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const brotherhood = await loadBrotherhood(supabase, String(brotherhoodId || ''))
    const path = resolveHiloMediaReference(supabase, brotherhood.crestPath)
    return {
      context: {
        canEdit: auth.canEdit,
        target: { id: brotherhood.id, title: brotherhood.name, status: brotherhood.status, panelHref: `/panel/hermandades/${brotherhood.id}` },
        hero: path ? { path, alt: defaultCrestAlt(brotherhood.name), credit: '', fit: 'contain' } : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir el escudo', error)
    return { error: message(error) }
  }
}

export async function prepareCrestPhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const brotherhood = await loadBrotherhood(supabase, value(formData, 'brotherhood_id'))
    const { extension } = metadata(formData)
    const path = `${crestStorageRoot(brotherhood.id)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar el escudo', error)
    return { error: message(error) }
  }
}

export async function saveCrestPhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  let cleanupPath = ''
  try {
    const brotherhood = await loadBrotherhood(supabase, value(formData, 'brotherhood_id'))
    const { fileType, fileSize, extension } = metadata(formData)
    const storagePath = assertCrestStoragePath(value(formData, 'storage_path'), { brotherhoodId: brotherhood.id, extension })
    cleanupPath = storagePath
    await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, bucket: BUCKET, label: 'El escudo' })

    if (fileType === 'image/svg+xml') {
      const downloaded = await supabase.storage.from(BUCKET).download(storagePath)
      if (downloaded.error) throw new Error(`No se pudo validar el SVG: ${downloaded.error.message}`)
      const reason = unsafeSvgReason(await downloaded.data.text())
      if (reason) throw new Error(reason)
    }

    const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl
    if (!publicUrl) throw new Error('No se pudo resolver la URL pública del escudo.')

    // Como el Panel: crest_path guarda la URL pública.
    const updated = await supabase
      .from('brotherhoods')
      .update({ crest_path: publicUrl })
      .eq('entity_id', brotherhood.id)
      .select('entity_id')
    if (updated.error) throw new Error(`No se pudo guardar el escudo: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar el escudo de esta Hermandad.')
    cleanupPath = ''

    const { error: auditError } = await supabase.from('audit_log').insert({
      actor_user_id: auth.user.id,
      actor_label: auth.user.name,
      action_type: 'update',
      object_type: 'brotherhood',
      object_id: brotherhood.id,
      entity_id: brotherhood.id,
      summary: `Escudo ${brotherhood.crestPath ? 'cambiado' : 'añadido'} desde la web: ${brotherhood.name}`,
      changed_fields: {
        crest_path: publicUrl,
        source: 'front_crest_photo',
        // El anterior se conserva en el almacenamiento para poder recuperarlo.
        previous: { crest_path: brotherhood.crestPath || null },
        file_type: fileType,
        file_size: fileSize,
        upload_mode: 'signed_direct',
      },
    })
    if (auditError) console.error('[Hilo Cofrade] No se pudo registrar el escudo', auditError)

    // El escudo sale en la ficha, el directorio, la portada, la Agenda, las
    // igualás y el Programa de Mano.
    try {
      revalidateTag('public-brotherhood-detail', { expire: 0 })
      revalidateTag('public-brotherhood-directory', { expire: 0 })
      revalidateTag('home-public', { expire: 0 })
      revalidateTag('public-agenda', { expire: 0 })
      revalidateTag('public-crew-events', { expire: 0 })
      revalidatePath('/hermandades')
      if (brotherhood.slug) revalidatePath(`/hermandades/${brotherhood.slug}`)
      revalidatePath(`/panel/hermandades/${brotherhood.id}`)
    } catch (error) {
      console.error('[Hilo Cofrade] Escudo guardado, pero no se pudo revalidar toda la navegación', error)
    }

    return {
      saved: true,
      photo: { path: publicUrl, alt: defaultCrestAlt(brotherhood.name), credit: '', fit: 'contain' },
      message: brotherhood.crestPath ? 'Escudo cambiado.' : 'Escudo añadido.',
    }
  } catch (error) {
    if (cleanupPath) await supabase.storage.from(BUCKET).remove([cleanupPath])
    console.error('[Hilo Cofrade] No se pudo guardar el escudo', error)
    return { error: message(error) }
  }
}
