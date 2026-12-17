'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { unsafeSvgReason } from '@/lib/brotherhood-crest-upload'
import {
  assertBandSlug,
  assertBandStoragePath,
  bandStorageRoot,
  bandUploadMetadata,
  defaultBandLogoAlt,
  defaultBandPhotoAlt,
} from '@/lib/band-photo-upload'
import { panelEditor } from '@/lib/panel/front-auth'
import { assertStoredImageUpload } from '@/lib/panel/signed-image-upload'
import { resolveHiloMediaReference } from '@/lib/supabase/hilo-media-paths'
import { createClient } from '@/lib/supabase/server'

// Logotipo y foto principal de una Banda cambiados desde la web con la sesión
// del Panel abierta (#bandas-lapiz): cabecera y «de un vistazo» de su ficha y
// tarjetas del directorio de Bandas.
//
// Guarda lo mismo que el editor multimedia del Panel (bands.logo_path y
// bands.hero_image_* con la URL pública, carpeta bandas/{id}/logo|hero/), pero
// con subida firmada directa desde el móvil, sin redirecciones y sin borrar la
// imagen anterior del almacenamiento: queda en la auditoría para recuperarla.
// La Banda se identifica por su slug: el directorio no envía ids al navegador.

const BUCKET = 'hilo-media'

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback
}

function metadata(kind, formData) {
  return bandUploadMetadata(kind, {
    fileName: value(formData, 'file_name'),
    fileType: value(formData, 'file_type'),
    fileSize: value(formData, 'file_size'),
  })
}

async function loadBand(supabase, slug) {
  const entity = await supabase
    .from('entities')
    .select('id, name, slug, status')
    .eq('slug', assertBandSlug(slug))
    .eq('entity_type', 'band')
    .neq('status', 'archived')
    .maybeSingle()
  if (entity.error) throw new Error('No se pudo cargar la Banda.')
  if (!entity.data) throw new Error('La Banda no existe o está archivada.')
  const band = await supabase
    .from('bands')
    .select('logo_path, hero_image_path, hero_image_alt, hero_image_credit')
    .eq('entity_id', entity.data.id)
    .maybeSingle()
  if (band.error) throw new Error('No se pudo comprobar la imagen actual de la Banda.')
  if (!band.data) throw new Error('No existe la ficha especializada de la Banda.')
  return { ...entity.data, ...band.data }
}

// Dónde se ve: ficha, directorio (logotipo), portada y Agenda.
function refresh(band, kind) {
  try {
    revalidateTag('public-band-detail', { expire: 0 })
    if (kind === 'logo') {
      revalidateTag('public-band-directory', { expire: 0 })
      revalidateTag('home-public', { expire: 0 })
      revalidateTag('public-agenda', { expire: 0 })
      revalidateTag('public-concert-events', { expire: 0 })
      revalidatePath('/bandas', 'layout')
    }
    if (band.slug) revalidatePath(`/bandas/${band.slug}`)
    revalidatePath(`/panel/bandas/${band.id}`)
    revalidatePath(`/panel/bandas/${band.id}/multimedia`)
  } catch (error) {
    console.error('[Hilo Cofrade] Imagen de Banda guardada, pero no se pudo revalidar toda la navegación', error)
  }
}

async function audit(supabase, user, band, summary, changes) {
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: 'update',
    object_type: 'band',
    object_id: band.id,
    entity_id: band.id,
    summary,
    changed_fields: changes,
  })
  if (error) console.error('[Hilo Cofrade] No se pudo registrar la imagen de la Banda', error)
}

async function load(kind, slug) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const band = await loadBand(supabase, String(slug || ''))
    const current = kind === 'logo' ? band.logo_path : band.hero_image_path
    const path = resolveHiloMediaReference(supabase, current || '')
    return {
      context: {
        canEdit: auth.canEdit,
        creditEditable: kind === 'hero',
        target: { id: band.id, title: band.name, status: band.status, panelHref: `/panel/bandas/${band.id}/multimedia` },
        hero: path ? (kind === 'logo'
          ? { path, alt: defaultBandLogoAlt(band.name), credit: '', fit: 'contain' }
          : { path, alt: band.hero_image_alt || defaultBandPhotoAlt(band.name), credit: band.hero_image_credit || '', fit: 'cover' })
          : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la imagen de la Banda', error)
    return { error: message(error, 'No se pudo abrir la ficha de la Banda.') }
  }
}

async function prepare(kind, formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const band = await loadBand(supabase, value(formData, 'band_slug'))
    const { extension } = metadata(kind, formData)
    const path = `${bandStorageRoot(band.id, kind)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la imagen de la Banda', error)
    return { error: message(error, 'No se ha podido preparar la subida.') }
  }
}

async function save(kind, formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  let cleanupPath = ''
  try {
    const band = await loadBand(supabase, value(formData, 'band_slug'))
    const { fileType, fileSize, extension } = metadata(kind, formData)
    const storagePath = assertBandStoragePath(value(formData, 'storage_path'), { bandId: band.id, kind, extension })
    cleanupPath = storagePath
    await assertStoredImageUpload(supabase, {
      storagePath,
      fileType,
      fileSize,
      bucket: BUCKET,
      label: kind === 'logo' ? 'El logotipo' : 'La foto',
    })

    if (fileType === 'image/svg+xml') {
      const downloaded = await supabase.storage.from(BUCKET).download(storagePath)
      if (downloaded.error) throw new Error(`No se pudo validar el SVG: ${downloaded.error.message}`)
      const reason = unsafeSvgReason(await downloaded.data.text())
      if (reason) throw new Error(reason)
    }

    const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl
    if (!publicUrl) throw new Error('No se pudo resolver la URL pública de la imagen.')

    const credit = value(formData, 'credit').slice(0, 160) || null
    const alt = value(formData, 'alt_text').slice(0, 300) || defaultBandPhotoAlt(band.name)
    const changes = kind === 'logo'
      ? { logo_path: publicUrl }
      : { hero_image_path: publicUrl, hero_image_alt: alt, hero_image_credit: credit }
    const previous = kind === 'logo'
      ? { logo_path: band.logo_path || null }
      : { hero_image_path: band.hero_image_path || null, hero_image_alt: band.hero_image_alt || null, hero_image_credit: band.hero_image_credit || null }

    // Como el Panel: la ruta guarda la URL pública.
    const updated = await supabase.from('bands').update(changes).eq('entity_id', band.id).select('entity_id')
    if (updated.error) throw new Error(`No se pudo guardar la imagen: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar las imágenes de esta Banda.')
    cleanupPath = ''

    const had = Boolean(kind === 'logo' ? band.logo_path : band.hero_image_path)
    const what = kind === 'logo'
      ? `Logotipo ${had ? 'cambiado' : 'añadido'}`
      : `Foto principal ${had ? 'cambiada' : 'añadida'}`
    await audit(supabase, auth.user, band, `${what} desde la web: ${band.name}`, {
      ...changes,
      source: kind === 'logo' ? 'front_band_logo' : 'front_band_photo',
      // La anterior se conserva en el almacenamiento para poder recuperarla.
      previous,
      file_type: fileType,
      file_size: fileSize,
      upload_mode: 'signed_direct',
    })

    refresh(band, kind)
    return {
      saved: true,
      photo: kind === 'logo'
        ? { path: publicUrl, alt: defaultBandLogoAlt(band.name), credit: '', fit: 'contain' }
        : { path: publicUrl, alt, credit: credit || '', fit: 'cover' },
      message: kind === 'logo' ? (had ? 'Logotipo cambiado.' : 'Logotipo añadido.') : (had ? 'Foto cambiada.' : 'Foto añadida.'),
    }
  } catch (error) {
    if (cleanupPath) await supabase.storage.from(BUCKET).remove([cleanupPath])
    console.error('[Hilo Cofrade] No se pudo guardar la imagen de la Banda', error)
    return { error: message(error, 'No se ha podido guardar la imagen. Inténtalo de nuevo.') }
  }
}

export async function loadBandLogoAction(slug) { return load('logo', slug) }
export async function prepareBandLogoUploadAction(formData) { return prepare('logo', formData) }
export async function saveBandLogoAction(formData) { return save('logo', formData) }

export async function loadBandPhotoAction(slug) { return load('hero', slug) }
export async function prepareBandPhotoUploadAction(formData) { return prepare('hero', formData) }
export async function saveBandPhotoAction(formData) { return save('hero', formData) }

// Solo el crédito de la foto que ya está (sin subir otra).
export async function saveBandPhotoCreditAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const band = await loadBand(supabase, value(formData, 'band_slug'))
    if (!band.hero_image_path) throw new Error('La Banda todavía no tiene foto principal.')
    const credit = value(formData, 'credit').slice(0, 160) || null
    const updated = await supabase.from('bands').update({ hero_image_credit: credit }).eq('entity_id', band.id).select('entity_id')
    if (updated.error) throw new Error(`No se pudo guardar el crédito: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar las imágenes de esta Banda.')
    await audit(supabase, auth.user, band, `Crédito de la foto cambiado desde la web: ${band.name}`, {
      hero_image_credit: credit,
      source: 'front_band_photo_credit',
      previous: { hero_image_credit: band.hero_image_credit || null },
    })
    refresh(band, 'hero')
    return { saved: true, credit: credit || '', message: 'Crédito guardado.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar el crédito de la Banda', error)
    return { error: message(error, 'No se ha podido guardar el crédito.') }
  }
}
