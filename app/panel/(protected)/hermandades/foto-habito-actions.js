'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { panelEditor } from '@/lib/panel/front-auth'
import { assertStoredImageUpload, imageUploadMetadata } from '@/lib/panel/signed-image-upload'
import { resolveHiloMediaReference } from '@/lib/supabase/hilo-media-paths'
import { createClient } from '@/lib/supabase/server'

// Dibujo o foto de la túnica de nazareno cambiada desde la ficha pública de la
// Hermandad con la sesión del Panel abierta (#habitos-foto-front).
//
// Misma imagen que guarda el Panel (brotherhood_habits.image_path, ruta
// habitos/{hermandad}/{hábito}/…), pero con subida firmada directa desde el
// móvil, sin redirecciones y sin borrar la imagen anterior del almacenamiento:
// queda registrada en la auditoría para poder recuperarla.

const BUCKET = 'hilo-media'
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/i

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se ha podido guardar la imagen. Inténtalo de nuevo.'
}

async function loadHabit(supabase, habitId) {
  if (!UUID_PATTERN.test(String(habitId || ''))) throw new Error('Hábito no válido.')
  const habit = await supabase
    .from('brotherhood_habits')
    .select('id, name, status, brotherhood_entity_id, image_path, image_alt')
    .eq('id', habitId)
    .maybeSingle()
  if (habit.error) throw new Error('No se pudo cargar el hábito.')
  if (!habit.data || habit.data.status === 'archived') throw new Error('El hábito no existe.')
  const brotherhood = await supabase.from('entities').select('id, name, slug').eq('id', habit.data.brotherhood_entity_id).eq('entity_type', 'brotherhood').maybeSingle()
  if (brotherhood.error || !brotherhood.data) throw new Error('No se pudo cargar la Hermandad.')
  return { habit: habit.data, brotherhood: brotherhood.data }
}

// Solo editores: los borradores nunca viajan en la ficha pública ni en su caché.
// Leemos los registros ya creados, sin insertar ni inventar un hábito.
export async function listHabitPhotoTargetsAction(brotherhoodId) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    if (!UUID_PATTERN.test(String(brotherhoodId || ''))) throw new Error('Hermandad no válida.')
    const supabase = await createClient()
    const entity = await supabase.from('entities').select('id').eq('id', brotherhoodId).eq('entity_type', 'brotherhood').maybeSingle()
    if (entity.error || !entity.data) throw new Error('No se pudo cargar la Hermandad.')
    const result = await supabase.from('brotherhood_habits')
      .select('id, name, status, image_path, image_alt')
      .eq('brotherhood_entity_id', brotherhoodId)
      .neq('status', 'archived')
      .order('sort_order')
      .order('name')
    if (result.error) throw new Error('No se pudieron cargar los hábitos.')
    return { habits: (result.data || []).map((habit) => ({
      id: habit.id,
      name: habit.name,
      status: habit.status,
      image: resolveHiloMediaReference(supabase, habit.image_path) || '',
      alt: habit.image_alt || '',
    })) }
  } catch (error) {
    return { error: message(error) }
  }
}

function storageRoot({ habit }) {
  return `habitos/${habit.brotherhood_entity_id}/${habit.id}`
}

export async function loadHabitPhotoAction(habitId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { habit, brotherhood } = await loadHabit(supabase, String(habitId || ''))
    const path = resolveHiloMediaReference(supabase, habit.image_path)
    return {
      context: {
        canEdit: auth.canEdit,
        target: { id: habit.id, title: habit.name, subtitle: brotherhood.name, status: habit.status, panelHref: `/panel/hermandades/${brotherhood.id}/habito#habit-${habit.id}` },
        hero: path ? { path, alt: habit.image_alt || '', credit: '', fit: 'contain' } : null,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la imagen del hábito', error)
    return { error: message(error) }
  }
}

export async function prepareHabitPhotoUploadAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const context = await loadHabit(supabase, value(formData, 'habit_id'))
    const { extension } = imageUploadMetadata(formData, 'La imagen del hábito')
    const path = `${storageRoot(context)}/${randomUUID()}.${extension}`
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw new Error(`No se pudo preparar la subida: ${signed.error.message}`)
    if (!signed.data?.token) throw new Error('No se pudo generar el permiso temporal de subida.')
    return { upload: { path, token: signed.data.token } }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo preparar la imagen del hábito', error)
    return { error: message(error) }
  }
}

export async function saveHabitPhotoAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  let cleanupPath = ''
  try {
    const context = await loadHabit(supabase, value(formData, 'habit_id'))
    const { habit, brotherhood } = context
    const { fileType, fileSize, extension } = imageUploadMetadata(formData, 'La imagen del hábito')
    const storagePath = value(formData, 'storage_path')
    const prefix = `${storageRoot(context)}/`
    const fileName = storagePath.startsWith(prefix) ? storagePath.slice(prefix.length) : ''
    const match = fileName.match(FILE_PATTERN)
    if (!match || storagePath.includes('..')) throw new Error('La ruta temporal de la imagen no pertenece a este hábito.')
    if (match[1].toLowerCase() !== extension) throw new Error('El formato de la imagen no coincide con la ruta temporal.')
    cleanupPath = storagePath
    await assertStoredImageUpload(supabase, { storagePath, fileType, fileSize, bucket: BUCKET, label: 'La imagen del hábito' })

    // Como en el Panel, se guarda la ruta del almacenamiento, no la URL.
    const payload = {
      image_path: storagePath,
      image_alt: (value(formData, 'alt_text') || `Túnica de nazareno: ${habit.name}`).slice(0, 500),
    }
    const updated = await supabase.from('brotherhood_habits').update(payload).eq('id', habit.id).select('id')
    if (updated.error) throw new Error(`No se pudo guardar la imagen: ${updated.error.message}`)
    if (!updated.data?.length) throw new Error('No tienes permiso para cambiar este hábito.')
    cleanupPath = ''

    const { error: auditError } = await supabase.from('audit_log').insert({
      actor_user_id: auth.user.id,
      actor_label: auth.user.name,
      action_type: 'update',
      object_type: 'brotherhood_habit',
      object_id: habit.id,
      entity_id: brotherhood.id,
      summary: `Imagen de la túnica cambiada desde la web: ${habit.name}`,
      changed_fields: {
        ...payload,
        source: 'front_habit_photo',
        // La anterior se conserva en el almacenamiento para poder recuperarla.
        previous: { image_path: habit.image_path || null, image_alt: habit.image_alt || null },
        file_type: fileType,
        file_size: fileSize,
        upload_mode: 'signed_direct',
      },
    })
    if (auditError) console.error('[Hilo Cofrade] No se pudo registrar la imagen del hábito', auditError)

    try {
      revalidateTag('public-brotherhood-detail', { expire: 0 })
      revalidatePath('/hermandades')
      if (brotherhood.slug) revalidatePath(`/hermandades/${brotherhood.slug}`)
      revalidatePath(`/panel/hermandades/${brotherhood.id}`)
      revalidatePath(`/panel/hermandades/${brotherhood.id}/habito`)
    } catch (error) {
      console.error('[Hilo Cofrade] Imagen guardada, pero no se pudo revalidar toda la navegación', error)
    }

    return {
      saved: true,
      photo: { path: supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl, alt: payload.image_alt, credit: '', fit: 'contain' },
      message: habit.status === 'published' ? 'Imagen guardada en la túnica.' : 'Imagen guardada en el hábito. Se mantiene su estado editorial y no se publica automáticamente.',
    }
  } catch (error) {
    if (cleanupPath) await supabase.storage.from(BUCKET).remove([cleanupPath])
    console.error('[Hilo Cofrade] No se pudo guardar la imagen del hábito', error)
    return { error: message(error) }
  }
}
