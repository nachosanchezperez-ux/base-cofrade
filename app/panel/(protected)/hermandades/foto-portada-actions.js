'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { normalizeCrossGuideCredit } from '@/lib/brotherhood-cross-guide'
import { imageDimension, planCoverLink } from '@/lib/crew-photo-edit'
import { panelEditor } from '@/lib/panel/front-auth'
import { focusColumns, focusPosition, linkFocus, parseFocus, sameFocus } from '@/lib/photo-focus'
import { assertStoredImageUpload, imageUploadMetadata } from '@/lib/panel/signed-image-upload'
import { createClient } from '@/lib/supabase/server'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'

// Foto de portada de un elemento del cortejo (HC-CORTEJO-VISUAL-01): un paso o
// una pieza de Patrimonio (insignias), cambiada desde «En la calle» con la
// sesión del Panel. También la de una imagen titular, desde las tarjetas de la
// Agenda y de las rutas de besamanos (HC-AGENDA-LAPIZ-01): es la foto que la
// Agenda usa para los cultos sin foto propia y la de la ficha de la Imagen.
// Es la misma portada que usan su ficha, Patrimonio, el Programa de Mano y las
// igualás: un media_asset (crédito en author_name) y
// su vínculo en entity_media. La portada anterior pasa a la galería; nada se
// borra y el cambio queda en audit_log.

const BUCKET = 'hilo-media'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/i
const PUBLIC_RIGHTS = ['owned', 'authorized', 'licensed', 'public_domain']
// event: cartel o foto de un concierto desde la Agenda (HC-AGENDA-LAPIZ-02).
const TYPES = { step: 'Paso', heritage_asset: 'Pieza', image: 'Imagen', event: 'Acto' }
// Pasos e imágenes llenan su hueco (recorte); las piezas se ven enteras.
const COVER_TYPES = ['step', 'image']
const fitFor = (entity, presentation = '') => {
  // Un concierto elige foto (recorte) o cartel (entero), como las salidas.
  if (entity.entity_type === 'event') return presentation === 'contain' ? 'contain' : 'cover'
  return COVER_TYPES.includes(entity.entity_type) ? 'cover' : 'contain'
}
const fromAgenda = (entity) => entity.entity_type === 'image' || entity.entity_type === 'event'

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar la foto. Inténtalo de nuevo.'
}

function storageRoot(entity) {
  // Pasos: la misma carpeta que las fotos de igualás del Paso. Imágenes: la de
  // su multimedia en el Panel ({id de la imagen}/…).
  if (entity.entity_type === 'event') return entity.id
  return COVER_TYPES.includes(entity.entity_type) ? entity.id : `patrimonio/${entity.id}`
}

async function loadContext(supabase, entityId) {
  if (!UUID_PATTERN.test(String(entityId || ''))) throw new Error('Elemento no válido.')
  const entity = await supabase.from('entities').select('id, name, slug, status, entity_type').eq('id', entityId).maybeSingle()
  if (entity.error) throw new Error('No se pudo cargar el elemento.')
  if (!entity.data || !TYPES[entity.data.entity_type]) throw new Error('Este elemento no admite foto desde aquí.')
  // Hermandad a la que pertenece (para refrescar su ficha).
  let brotherhoodIds = []
  if (entity.data.entity_type === 'step') {
    const links = await supabase.from('brotherhood_steps').select('brotherhood_entity_id').eq('step_entity_id', entityId)
    brotherhoodIds = (links.data || []).map((row) => row.brotherhood_entity_id)
  } else if (entity.data.entity_type === 'image') {
    const links = await supabase.from('brotherhood_images').select('brotherhood_entity_id').eq('image_entity_id', entityId)
    brotherhoodIds = (links.data || []).map((row) => row.brotherhood_entity_id)
  } else if (entity.data.entity_type === 'event') {
    const event = await supabase.from('events').select('brotherhood_entity_id').eq('entity_id', entityId).maybeSingle()
    if (event.data?.brotherhood_entity_id) brotherhoodIds = [event.data.brotherhood_entity_id]
  } else {
    const piece = await supabase.from('heritage_assets').select('parent_entity_id').eq('entity_id', entityId).maybeSingle()
    if (piece.data?.parent_entity_id) brotherhoodIds = [piece.data.parent_entity_id]
  }
  const brotherhoods = brotherhoodIds.length
    ? (await supabase.from('entities').select('id, slug').in('id', brotherhoodIds)).data || []
    : []
  const links = await supabase.from('entity_media').select('id, media_asset_id, relation_type, is_cover, sort_order, fit_mode, focus_x, focus_y, mobile_focus_x, mobile_focus_y').eq('entity_id', entityId)
  if (links.error) throw new Error(`No se pudo comprobar la foto actual: ${links.error.message}`)
  const usable = (links.data || []).filter((link) => !['hero', 'logo'].includes(link.relation_type)).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const current = usable.find((link) => link.is_cover) || usable.find((link) => link.relation_type === 'cover') || usable[0] || null
  const asset = current
    ? (await supabase.from('media_assets').select('id, storage_path, alt_text, title, author_name, rights_status').eq('id', current.media_asset_id).in('rights_status', PUBLIC_RIGHTS).maybeSingle()).data
    : null
  return { entity: entity.data, brotherhoods, links: links.data || [], asset: asset?.storage_path ? asset : null, currentFit: current?.fit_mode || '', currentLink: asset?.storage_path ? current : null }
}

function publicUrl(supabase, path) {
  if (!path || path.startsWith('/') || /^https?:\/\//i.test(path)) return path || ''
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

function refresh(context) {
  revalidateTag('public-brotherhood-detail', { expire: 0 })
  revalidateTag('public-holy-week-programme', { expire: 0 })
  for (const brotherhood of context.brotherhoods) if (brotherhood.slug) revalidatePath(`/hermandades/${brotherhood.slug}`)
  if (context.entity.entity_type === 'step' && context.entity.slug) revalidatePath(`/pasos/${context.entity.slug}`)
  if (context.entity.entity_type === 'event') revalidateAgendaPhotos()
  if (context.entity.entity_type === 'image') {
    revalidateTag('public-image-detail', { expire: 0 })
    // Vírgenes Coronadas usa la portada de la imagen (#coronadas-lapiz-foto).
    revalidateTag('virgenes-coronadas', { expire: 0 })
    revalidatePath('/virgenes-coronadas')
    if (context.entity.slug) revalidatePath(`/imagenes/${context.entity.slug}`)
    // Agenda, sus páginas (rutas de besamanos incluidas) y la portada.
    revalidateAgendaPhotos()
  }
}

async function audit(supabase, auth, context, { objectType, objectId, summary, changes }) {
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: auth.user.id,
    actor_label: auth.user.name,
    action_type: 'update',
    object_type: objectType,
    object_id: objectId,
    entity_id: context.entity.id,
    summary,
    changed_fields: changes,
  })
  if (error) console.error('[Hilo Cofrade] No se pudo registrar el cambio de foto', error)
}

export async function loadEntityCoverPhotoAction(entityId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, String(entityId || ''))
    return {
      context: {
        canEdit: auth.canEdit,
        target: { id: context.entity.id, title: TYPES[context.entity.entity_type], subtitle: context.entity.name },
        creditEditable: Boolean(context.asset),
        hero: context.asset ? {
          path: publicUrl(supabase, context.asset.storage_path),
          alt: context.asset.alt_text || context.asset.title || context.entity.name,
          credit: normalizeCrossGuideCredit(context.asset.author_name),
          fit: context.entity.entity_type === 'event' ? (context.currentFit === 'contain' ? 'contain' : 'cover') : fitFor(context.entity),
          // Punto de encuadre guardado (#pasos-encuadre).
          focus: linkFocus(context.currentLink),
        } : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la foto del elemento', error)
    return { error: message(error) }
  }
}

export async function prepareEntityCoverPhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, value(formData, 'entity_id'))
    const { extension } = imageUploadMetadata(formData, 'La foto')
    const path = `${storageRoot(context.entity)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la foto del elemento', error)
    return { error: message(error) }
  }
}

export async function saveEntityCoverPhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  const undo = {}
  let storagePath = ''
  let assetId = null
  try {
    const context = await loadContext(supabase, value(formData, 'entity_id'))
    const { fileType, fileSize, extension } = imageUploadMetadata(formData, 'La foto')
    const path = value(formData, 'storage_path')
    const prefix = `${storageRoot(context.entity)}/`
    const match = (path.startsWith(prefix) ? path.slice(prefix.length) : '').match(FILE_PATTERN)
    if (!match || path.includes('..')) throw new Error('La ruta temporal de la foto no pertenece a este elemento.')
    if (match[1].toLowerCase() !== extension) throw new Error('El formato de la foto no coincide con la ruta temporal.')
    storagePath = path
    await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, bucket: BUCKET, label: 'La foto' })

    const credit = normalizeCrossGuideCredit(value(formData, 'credit'))
    const alt = (value(formData, 'alt_text') || context.entity.name).slice(0, 500)
    const fit = fitFor(context.entity, value(formData, 'presentation'))
    // Punto de encuadre elegido al subir (#pasos-encuadre); sin él, el centro.
    const focus = fit === 'cover' ? parseFocus(value(formData, 'focus_x'), value(formData, 'focus_y')) : null
    const asset = await supabase.from('media_assets').insert({
      storage_path: storagePath,
      media_type: 'image',
      title: context.entity.name,
      alt_text: alt,
      author_name: credit || null,
      rights_status: 'authorized',
      width_px: imageDimension(value(formData, 'width')),
      height_px: imageDimension(value(formData, 'height')),
    }).select('id').single()
    if (asset.error) throw new Error(`No se pudo registrar la foto: ${asset.error.message}`)
    assetId = asset.data.id

    const plan = planCoverLink(context.links, { mediaAssetId: assetId })
    if (plan.previousCoverIds.length) {
      const demote = await supabase.from('entity_media').update({ is_cover: false }).in('id', plan.previousCoverIds).select('id')
      if (demote.error) throw new Error(`No se pudo pasar la foto anterior a la galería: ${demote.error.message}`)
      undo.restoreCoverIds = plan.previousCoverIds
    }
    const insert = await supabase.from('entity_media').insert({
      entity_id: context.entity.id,
      media_asset_id: assetId,
      relation_type: 'cover',
      sort_order: 0,
      is_cover: true,
      fit_mode: fit,
      ...(focus ? focusColumns(focus) : {}),
      notes: fromAgenda(context.entity) ? 'Desde la Agenda' : 'Desde el cortejo de la ficha',
    }).select('id').single()
    if (insert.error) throw new Error(`No se pudo vincular la foto: ${insert.error.message}`)
    undo.insertedLinkId = insert.data.id

    await audit(supabase, auth, context, {
      objectType: 'entity_media',
      objectId: insert.data.id,
      summary: `Foto cambiada desde ${fromAgenda(context.entity) ? 'la Agenda' : 'el cortejo'}: ${context.entity.name}`,
      changes: { source: context.entity.entity_type === 'image' ? 'front_agenda_image_cover' : context.entity.entity_type === 'event' ? 'front_agenda_event_cover' : 'front_cortejo_cover', media_asset_id: assetId, storage_path: storagePath, author_name: credit || null, previous_cover_link_ids: plan.previousCoverIds, file_type: fileType, file_size: fileSize },
    })
    try { refresh(context) } catch (error) { console.error('[Hilo Cofrade] Foto guardada, pero no se pudo revalidar toda la navegación', error) }
    return {
      saved: true,
      photo: { path: publicUrl(supabase, storagePath), alt, credit, fit, ...(focus ? { focusPosition: focusPosition(focus) } : {}) },
      message: context.entity.entity_type === 'event'
        ? 'Guardado. Es la foto del acto en la Agenda y en la portada.'
        : context.entity.entity_type === 'image'
        ? 'Foto guardada. Es la de la imagen en su ficha, en la Agenda y en las rutas de besamanos.'
        : 'Foto guardada. Es la misma en su ficha, en Patrimonio y en el programa.',
    }
  } catch (error) {
    try {
      if (undo.insertedLinkId) await supabase.from('entity_media').delete().eq('id', undo.insertedLinkId)
      if (undo.restoreCoverIds?.length) await supabase.from('entity_media').update({ is_cover: true }).in('id', undo.restoreCoverIds)
      if (assetId) await supabase.from('media_assets').delete().eq('id', assetId)
      if (storagePath) await supabase.storage.from(BUCKET).remove([storagePath])
    } catch (rollbackError) {
      console.error('[Hilo Cofrade] No se pudo deshacer del todo la foto', rollbackError)
    }
    console.error('[Hilo Cofrade] No se pudo guardar la foto del elemento', error)
    return { error: message(error) }
  }
}

// Crédito de la foto actual sin volver a subirla (autor de la FOTO, no de la pieza).
export async function saveEntityCoverCreditAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, value(formData, 'entity_id'))
    if (!context.asset) throw new Error('Este elemento no tiene una foto con crédito editable. Sube una foto nueva.')
    const credit = normalizeCrossGuideCredit(value(formData, 'credit'))
    const previous = context.asset.author_name || null
    if ((previous || '') === credit) return { saved: true, unchanged: true, message: 'El crédito no ha cambiado.' }
    const updated = await supabase.from('media_assets').update({ author_name: credit || null }).eq('id', context.asset.id).select('id')
    if (updated.error) throw new Error(`No se pudo guardar el crédito: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar esta foto.')
    await audit(supabase, auth, context, {
      objectType: 'media_asset',
      objectId: context.asset.id,
      summary: `Crédito de la foto cambiado desde ${fromAgenda(context.entity) ? 'la Agenda' : 'el cortejo'}: ${context.entity.name}`,
      changes: { source: context.entity.entity_type === 'image' ? 'front_agenda_image_credit' : context.entity.entity_type === 'event' ? 'front_agenda_event_credit' : 'front_cortejo_credit', author_name: credit || null, previous: { author_name: previous } },
    })
    try { refresh(context) } catch (error) { console.error('[Hilo Cofrade] Crédito guardado, pero no se pudo revalidar toda la navegación', error) }
    return { saved: true, credit, message: credit ? 'Crédito guardado.' : 'Crédito retirado.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar el crédito', error)
    return { error: message(error) }
  }
}

// Solo el encuadre de la foto actual, sin volver a subirla (#pasos-encuadre):
// el punto que debe quedar a la vista cuando el hueco la recorta (cortejo,
// tarjetas, ficha, Programa de Mano, igualás). Pasos e imágenes; las piezas se
// ven enteras y no tienen encuadre.
export async function saveEntityCoverFocusAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, value(formData, 'entity_id'))
    if (!COVER_TYPES.includes(context.entity.entity_type)) throw new Error('Esta foto se ve entera: no tiene encuadre.')
    if (!context.currentLink) throw new Error('Este elemento todavía no tiene foto. Sube una primero.')
    const focus = parseFocus(value(formData, 'focus_x'), value(formData, 'focus_y'))
    if (!focus) throw new Error('No se pudo leer el punto de encuadre.')
    const previous = linkFocus(context.currentLink)
    if (sameFocus(previous, focus)) return { saved: true, unchanged: true, focusPosition: focusPosition(focus), message: 'El encuadre no ha cambiado.' }
    const updated = await supabase.from('entity_media').update(focusColumns(focus)).eq('id', context.currentLink.id).select('id')
    if (updated.error) throw new Error(`No se pudo guardar el encuadre: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar esta foto.')
    await audit(supabase, auth, context, {
      objectType: 'entity_media',
      objectId: context.currentLink.id,
      summary: `Encuadre de la foto cambiado desde ${fromAgenda(context.entity) ? 'la Agenda' : 'el cortejo'}: ${context.entity.name}`,
      changes: {
        source: context.entity.entity_type === 'image' ? 'front_agenda_image_focus' : 'front_cortejo_focus',
        ...focusColumns(focus),
        previous: {
          focus_x: context.currentLink.focus_x ?? null,
          focus_y: context.currentLink.focus_y ?? null,
          mobile_focus_x: context.currentLink.mobile_focus_x ?? null,
          mobile_focus_y: context.currentLink.mobile_focus_y ?? null,
        },
      },
    })
    try { refresh(context) } catch (error) { console.error('[Hilo Cofrade] Encuadre guardado, pero no se pudo revalidar toda la navegación', error) }
    return { saved: true, focusPosition: focusPosition(focus), message: 'Encuadre guardado.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar el encuadre', error)
    return { error: message(error) }
  }
}
