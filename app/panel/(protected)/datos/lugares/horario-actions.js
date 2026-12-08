'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requirePanelEditor } from '@/lib/panel/auth'
import { createClient } from '@/lib/supabase/server'
import { normalizeOpeningHours } from '@/lib/temple-hours'

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function value(formData, name) {
  return String(formData.get(name) || '').trim()
}

/**
 * Guarda el horario de un templo (HC-TEMPLOS-01). Un único registro por templo:
 * todas las Hermandades con esta Sede canónica lo comparten.
 * El texto publicado se guarda tal cual lo deja el editor; nunca se borra solo.
 */
export async function saveTempleHoursAction(formData) {
  const user = await requirePanelEditor()
  const supabase = await createClient()

  const placeId = value(formData, 'place_id')
  if (!UUID_PATTERN.test(placeId)) throw new Error('Templo no válido.')

  const verifiedAt = value(formData, 'opening_hours_verified_at')
  if (verifiedAt && (!ISO_DATE.test(verifiedAt) || Number.isNaN(Date.parse(`${verifiedAt}T00:00:00Z`)))) {
    throw new Error('La fecha de comprobación no es válida.')
  }
  const text = String(formData.get('opening_hours_text') || '').replace(/\r\n/g, '\n').trim()
  const structuredEnabled = value(formData, 'structured_enabled') === '1'

  const payload = {
    opening_hours_text: text || null,
    opening_hours_verified_at: verifiedAt || null,
  }

  let summary = { slots: 0, exceptions: 0 }
  if (structuredEnabled) {
    const { value: hours, errors } = normalizeOpeningHours(value(formData, 'opening_hours_json') || null)
    if (errors.length) throw new Error(`Revisa el horario: ${errors.join(' ')}`)
    if (hours?.slots?.length && !verifiedAt) throw new Error('Indica la fecha en que comprobaste el horario.')
    payload.opening_hours = hours
    summary = { slots: hours?.slots?.length || 0, exceptions: hours?.exceptions?.length || 0, seasons: hours?.seasons?.length || 0 }
  }

  const { data: previous, error: previousError } = await supabase
    .from('places')
    .select('opening_hours_text, opening_hours_verified_at')
    .eq('id', placeId)
    .single()
  if (previousError) throw new Error(`No se pudo leer el templo: ${previousError.message}`)

  const { data: place, error } = await supabase
    .from('places')
    .update(payload)
    .eq('id', placeId)
    .select('id, name')
    .single()
  if (error) throw new Error(`No se pudo guardar el horario: ${error.message}`)

  const { data: brotherhoods, error: brotherhoodsError } = await supabase
    .from('brotherhoods')
    .select('entity_id')
    .eq('canonical_see_place_id', placeId)
  if (brotherhoodsError) console.error('[Hilo Cofrade] No se pudieron leer las Hermandades del templo', brotherhoodsError)
  const brotherhoodIds = (brotherhoods || []).map((item) => item.entity_id)
  const { data: entities } = brotherhoodIds.length
    ? await supabase.from('entities').select('id, slug').in('id', brotherhoodIds)
    : { data: [] }

  const { error: auditError } = await supabase.from('audit_log').insert({
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: 'update',
    object_type: 'place',
    object_id: placeId,
    summary: `Horario del templo actualizado: ${place.name}`,
    changed_fields: {
      opening_hours_verified_at: { before: previous.opening_hours_verified_at, after: payload.opening_hours_verified_at },
      ...(previous.opening_hours_text !== payload.opening_hours_text ? { opening_hours_text: { before: previous.opening_hours_text, after: payload.opening_hours_text } } : {}),
      ...(structuredEnabled ? { opening_hours: summary } : {}),
    },
  })
  if (auditError) console.error('[Hilo Cofrade] No se pudo registrar el cambio de horario', auditError)

  for (const entity of entities || []) {
    if (entity.slug) revalidatePath(`/hermandades/${entity.slug}`)
    revalidatePath(`/panel/hermandades/${entity.id}`)
  }
  revalidatePath('/panel/datos/lugares')
  revalidatePath('/panel/datos/lugares/horarios')
  revalidatePath(`/panel/datos/lugares/${placeId}/horario`)
  redirect(`/panel/datos/lugares/${placeId}/horario?saved=1`)
}
