'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import {
  CREW_PHOTO_MODES,
  CREW_PHOTO_RIGHTS,
  assertCrewPhotoStoragePath,
  crewPhotoFraming,
  crewPhotoStorageRoot,
  crewPhotoPreviousAssets,
  crewPhotoSiblings,
  crewPhotoTargets,
  defaultCrewPhotoAlt,
  imageDimension,
  isUuid,
  normalizeCrewPhotoMode,
  planCoverLink,
} from '@/lib/crew-photo-edit'
import { EDITOR_ROLES, panelEditor } from '@/lib/panel/front-auth'
import { getCrewEventPhotoContext } from '@/lib/panel/crew-event-photos'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'
import { revalidatePublication } from '@/lib/panel/revalidate-publication'
import { assertStoredImageUpload, imageUploadMetadata } from '@/lib/panel/signed-image-upload'
import { createClient } from '@/lib/supabase/server'

// Foto de una igualá editada desde el listado del Panel (#igualas-foto-movil).
// Una subida, dos usos: la foto del Paso queda como portada del Paso y de la
// convocatoria; un cartel, solo de la convocatoria. Un único media_asset y
// varias filas en entity_media; las portadas anteriores pasan a la galería.

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar la foto. Inténtalo de nuevo.'
}

function normalizeCredit(input) {
  return String(input || '').trim().replace(/^fotograf(?:í|i)a\s*(?:[·•:|/–—-]\s*)?/i, '').trim().slice(0, 200)
}

async function loadContext(supabase, eventId) {
  if (!isUuid(eventId)) throw new Error('Convocatoria no válida.')
  const context = await getCrewEventPhotoContext(supabase, eventId)
  if (!context) throw new Error('La convocatoria no existe.')
  return context
}

function resolveTargets(formData, context) {
  const mode = normalizeCrewPhotoMode(value(formData, 'mode'), { hasSteps: context.steps.length > 0 })
  const stepId = mode === 'step' ? value(formData, 'step_id') : ''
  const targets = crewPhotoTargets({ mode, eventId: context.event.id, stepId, stepIds: context.steps.map((step) => step.id) })
  const step = mode === 'step' ? context.steps.find((item) => item.id === targets[0].entityId) : null
  return { mode, step, targets }
}

export async function loadCrewEventPhotoAction(eventId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, String(eventId || ''))
    return { context: { ...context, canEdit: EDITOR_ROLES.has(auth.user.role) } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la foto de la convocatoria', error)
    return { error: message(error) }
  }
}

export async function prepareCrewEventPhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadContext(supabase, value(formData, 'event_id'))
    const { mode, step } = resolveTargets(formData, context)
    const { extension } = imageUploadMetadata(formData, 'La foto')
    const root = crewPhotoStorageRoot({ mode, eventId: context.event.id, stepId: step?.id })
    const path = `${root}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from('hilo-media').createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la foto de la convocatoria', error)
    return { error: message(error) }
  }
}

async function createAsset(supabase, formData, { context, mode, step, path, fileType }) {
  const rights = value(formData, 'rights_status') || 'authorized'
  if (!Object.hasOwn(CREW_PHOTO_RIGHTS, rights)) throw new Error('La subida rápida solo admite material propio o autorizado.')
  const alt = value(formData, 'alt_text') || defaultCrewPhotoAlt({
    mode,
    stepName: step?.name,
    eventName: context.event.name,
    brotherhoodName: context.brotherhood?.name,
  })
  const result = await supabase
    .from('media_assets')
    .insert({
      storage_path: path,
      media_type: 'image',
      title: mode === 'step' ? step.name : context.event.name,
      alt_text: alt.slice(0, 500),
      author_name: normalizeCredit(value(formData, 'credit')) || null,
      rights_status: rights,
      width_px: imageDimension(value(formData, 'width')),
      height_px: imageDimension(value(formData, 'height')),
    })
    .select('id')
    .single()
  if (result.error) throw new Error(`No se pudo registrar la foto: ${result.error.message}`)
  return result.data.id
}

// Deja la foto como portada de una ficha sin duplicar relaciones. Devuelve lo
// necesario para deshacerlo si falla un paso posterior.
async function setCover(supabase, entityId, mediaAssetId, framing, note) {
  const current = await supabase
    .from('entity_media')
    .select('id, media_asset_id, relation_type, is_cover, focus_x, focus_y, mobile_focus_x, mobile_focus_y, fit_mode')
    .eq('entity_id', entityId)
  if (current.error) throw new Error(`No se pudo comprobar la portada actual: ${current.error.message}`)
  const plan = planCoverLink(current.data || [], { mediaAssetId })
  const undo = { entityId, previousCoverIds: plan.previousCoverIds, insertedId: null, updated: null }

  if (plan.previousCoverIds.length) {
    const demote = await supabase.from('entity_media').update({ is_cover: false }).in('id', plan.previousCoverIds)
    if (demote.error) throw Object.assign(new Error(`No se pudo pasar la portada anterior a la galería: ${demote.error.message}`), { undo })
  }

  if (plan.action === 'update') {
    undo.updated = (current.data || []).find((link) => link.id === plan.linkId)
    const update = await supabase.from('entity_media').update({ is_cover: true, ...framing }).eq('id', plan.linkId)
    if (update.error) throw Object.assign(new Error(`No se pudo actualizar la portada: ${update.error.message}`), { undo })
    return { undo, linkId: plan.linkId }
  }

  const insert = await supabase
    .from('entity_media')
    .insert({ entity_id: entityId, media_asset_id: mediaAssetId, relation_type: 'cover', sort_order: 0, is_cover: true, notes: note, ...framing })
    .select('id')
    .single()
  if (insert.error) throw Object.assign(new Error(`No se pudo vincular la foto: ${insert.error.message}`), { undo })
  undo.insertedId = insert.data.id
  return { undo, linkId: insert.data.id }
}

async function rollback(supabase, undos = [], { assetId = null, storagePath = '' } = {}) {
  for (const undo of [...undos].reverse()) {
    if (undo.insertedId) await supabase.from('entity_media').delete().eq('id', undo.insertedId)
    if (undo.updated) {
      const { id, media_asset_id: _asset, relation_type: _relation, ...previous } = undo.updated
      await supabase.from('entity_media').update(previous).eq('id', id)
    }
    if (undo.previousCoverIds?.length) await supabase.from('entity_media').update({ is_cover: true }).in('id', undo.previousCoverIds)
  }
  if (assetId) await supabase.from('media_assets').delete().eq('id', assetId)
  if (storagePath) await supabase.storage.from('hilo-media').remove([storagePath])
}

// Igualás y ensayos de la misma Hermandad cuya portada propia es una de las
// fotos que se están cambiando (#igualas-foto-replica).
async function findSiblingEvents(supabase, context, assetIds) {
  if (!assetIds.length || !context.brotherhood?.id) return []
  const links = await supabase
    .from('entity_media')
    .select('entity_id, is_cover')
    .in('media_asset_id', assetIds)
    .eq('is_cover', true)
  if (links.error) throw new Error(`No se pudieron buscar las convocatorias con la misma foto: ${links.error.message}`)
  const candidateIds = [...new Set((links.data || []).map((link) => link.entity_id).filter((id) => id && id !== context.event.id))]
  if (!candidateIds.length) return []
  const [events, entities] = await Promise.all([
    supabase.from('events').select('entity_id, event_category, brotherhood_entity_id').in('entity_id', candidateIds),
    supabase.from('entities').select('id').in('id', candidateIds).eq('entity_type', 'event').neq('status', 'archived'),
  ])
  if (events.error) throw new Error(`No se pudieron cargar las convocatorias con la misma foto: ${events.error.message}`)
  if (entities.error) throw new Error(`No se pudieron cargar las convocatorias con la misma foto: ${entities.error.message}`)
  const live = new Set((entities.data || []).map((item) => item.id))
  return crewPhotoSiblings({
    links: links.data || [],
    events: (events.data || []).filter((event) => live.has(event.entity_id)),
    eventId: context.event.id,
    brotherhoodId: context.brotherhood.id,
  })
}

function refresh(context, step) {
  // Calendario de igualás, Agenda (Hoy, Mañana, Fin de semana) y portada.
  revalidateTag('public-crew-events', { expire: 0 })
  // HC-PUBLISH-AUTO-01: la foto también sale en la portada.
  revalidatePublication(['iguala'])
  revalidateAgendaPhotos()
  // La portada del Paso se ve en su ficha y en la de la Hermandad.
  if (step) {
    revalidateTag('public-step-detail', { expire: 0 })
    revalidateTag('public-brotherhood-detail', { expire: 0 })
  }
  revalidatePath('/igualas-y-ensayos')
  revalidatePath('/panel/igualas-y-ensayos')
  revalidatePath(`/panel/igualas-y-ensayos/${context.event.id}`)
  if (context.event.slug) revalidatePath(`/igualas-y-ensayos/${context.event.slug}`)
  if (step?.slug) revalidatePath(`/pasos/${step.slug}`)
  if (step) revalidatePath(`/panel/pasos/${step.id}`)
  if (context.brotherhood?.slug) revalidatePath(`/hermandades/${context.brotherhood.slug}`)
}

export async function saveCrewEventPhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const { user } = auth
  const supabase = await createClient()
  const undos = []
  let assetId = null
  let createdAsset = false
  let storagePath = ''

  try {
    const context = await loadContext(supabase, value(formData, 'event_id'))
    const { mode, step, targets } = resolveTargets(formData, context)
    const framing = crewPhotoFraming({ mode, focusX: value(formData, 'focus_x'), focusY: value(formData, 'focus_y') })
    const existingId = value(formData, 'media_asset_id')

    if (existingId) {
      // Reutilizar una foto ya archivada: solo las vinculadas a esta
      // convocatoria, sus Pasos, sus titulares o su Hermandad.
      if (!context.gallery.some((item) => item.id === existingId)) throw new Error('Esa foto no está disponible para esta convocatoria.')
      assetId = existingId
    } else {
      const { fileType, fileSize, extension } = imageUploadMetadata(formData, 'La foto')
      const root = crewPhotoStorageRoot({ mode, eventId: context.event.id, stepId: step?.id })
      storagePath = assertCrewPhotoStoragePath(value(formData, 'storage_path'), root, extension)
      await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, label: 'La foto' })
      assetId = await createAsset(supabase, formData, { context, mode, step, path: storagePath, fileType })
      createdAsset = true
    }

    // Las demás igualás y ensayos que enseñaban esta misma foto como suya
    // reciben la nueva (o el nuevo encuadre).
    const previousAssetIds = crewPhotoPreviousAssets({ mode, eventId: context.event.id, stepId: step?.id, covers: context.covers })
    const siblingIds = await findSiblingEvents(supabase, context, previousAssetIds)

    const linkIds = []
    for (const target of [...targets, ...siblingIds.map((entityId) => ({ entityId, role: 'sibling' }))]) {
      const note = target.role === 'step'
        ? 'Portada del Paso (desde igualás)'
        : target.role === 'sibling'
        ? 'Misma foto que otra convocatoria (cambiada desde igualás)'
        : (mode === 'poster' ? 'Cartel de la convocatoria' : 'Foto de la convocatoria')
      try {
        const { undo, linkId } = await setCover(supabase, target.entityId, assetId, framing, note)
        undos.push(undo)
        linkIds.push(linkId)
      } catch (error) {
        if (error?.undo) undos.push(error.undo)
        throw error
      }
    }

    const { error: auditError } = await supabase.from('audit_log').insert({
      actor_user_id: user.id,
      actor_label: user.name,
      action_type: 'link',
      object_type: 'entity_media',
      object_id: linkIds[0],
      entity_id: context.event.id,
      summary: mode === 'step'
        ? `Foto de ${step.name} vinculada al Paso y a ${context.event.name}`
        : `${CREW_PHOTO_MODES[mode]} de ${context.event.name}`,
      changed_fields: {
        mode,
        media_asset_id: assetId,
        reused_asset: !createdAsset,
        targets: targets.map((target) => target.entityId),
        // #igualas-foto-replica: otras convocatorias con la misma foto.
        replicated_event_ids: siblingIds,
        previous_asset_ids: previousAssetIds,
        link_ids: linkIds,
        framing,
        upload_mode: createdAsset ? 'signed_direct' : 'existing_asset',
      },
    })
    if (auditError) console.error('[Hilo Cofrade] No se pudo registrar la foto de la convocatoria', auditError)

    try {
      refresh(context, step)
    } catch (error) {
      console.error('[Hilo Cofrade] Foto guardada, pero no se pudo revalidar toda la navegación', error)
    }

    const next = await getCrewEventPhotoContext(supabase, context.event.id)
    const base = mode === 'step'
      ? `Foto guardada en la convocatoria y en ${step.shortName || step.name}.`
      : (mode === 'poster' ? 'Cartel guardado en la convocatoria.' : 'Foto guardada en la convocatoria.')
    const also = siblingIds.length === 1
      ? ' También en otra convocatoria que tenía la misma foto.'
      : siblingIds.length > 1 ? ` También en ${siblingIds.length} convocatorias más que tenían la misma foto.` : ''
    return {
      saved: true,
      photo: next?.photo || null,
      alsoEventIds: siblingIds,
      message: `${base}${also}`,
    }
  } catch (error) {
    await rollback(supabase, undos, { assetId: createdAsset ? assetId : null, storagePath })
    console.error('[Hilo Cofrade] No se pudo guardar la foto de la convocatoria', error)
    return { error: message(error) }
  }
}
