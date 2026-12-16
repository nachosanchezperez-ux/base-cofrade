'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requirePanelEditor } from '@/lib/panel/auth'
import { CONTRIBUTION_STATUS_LABELS, isMissingCategoryColumn } from '@/lib/panel/contributions'
import { linkContributionToObject } from '@/lib/panel/contribution-links'
import { composeCategoryContribution, contributionCategory, contributionPayload } from '@/lib/contributions/categories'
import { createClient } from '@/lib/supabase/server'

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FINAL_STATUSES = new Set(['accepted', 'rejected', 'applied', 'expired'])

function value(formData, name) {
  return String(formData.get(name) || '').normalize('NFC').trim()
}

export async function reviewContributionAction(formData) {
  const user = await requirePanelEditor()
  const contributionId = value(formData, 'contribution_id')
  const status = value(formData, 'status')
  const internalNotes = value(formData, 'internal_notes')
  const resolutionSummary = value(formData, 'resolution_summary')

  if (!UUID_PATTERN.test(contributionId)) throw new Error('La aportación no es válida.')
  if (!Object.hasOwn(CONTRIBUTION_STATUS_LABELS, status)) throw new Error('El estado editorial no es válido.')
  if (internalNotes.length > 4000) throw new Error('Las notas internas superan 4.000 caracteres.')
  if (resolutionSummary.length > 2000) throw new Error('El resumen de resolución supera 2.000 caracteres.')

  const supabase = await createClient()
  const current = await supabase
    .from('contributions')
    .select('id, title, status, assigned_to')
    .eq('id', contributionId)
    .maybeSingle()
  if (current.error || !current.data) throw new Error('La aportación ya no está disponible.')

  const payload = {
    status,
    internal_notes: internalNotes || null,
    resolution_summary: resolutionSummary || null,
    reviewed_by: user.id,
    reviewed_at: new Date().toISOString(),
    resolved_at: FINAL_STATUSES.has(status) ? new Date().toISOString() : null,
  }
  if (formData.has('assign_to_me')) payload.assigned_to = user.id
  if (formData.has('unassign')) payload.assigned_to = null

  const updated = await supabase
    .from('contributions')
    .update(payload)
    .eq('id', contributionId)
    .select('id')
    .single()
  if (updated.error) throw new Error(`No se pudo actualizar la aportación: ${updated.error.message}`)

  if (['accepted', 'applied'].includes(status)) {
    const attachments = await supabase
      .from('contribution_attachments')
      .update({ status: 'accepted', reviewed_at: new Date().toISOString() })
      .eq('contribution_id', contributionId)
      .eq('status', 'quarantined')
    if (attachments.error) console.error('[Hilo Cofrade] No se pudo actualizar la revisión de adjuntos', attachments.error)
  } else if (['rejected', 'expired'].includes(status)) {
    const attachments = await supabase
      .from('contribution_attachments')
      .update({ status: 'rejected', reviewed_at: new Date().toISOString() })
      .eq('contribution_id', contributionId)
      .eq('status', 'quarantined')
    if (attachments.error) console.error('[Hilo Cofrade] No se pudo actualizar la revisión de adjuntos', attachments.error)
  }

  const audit = await supabase.from('audit_log').insert({
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: 'update',
    object_type: 'contribution',
    object_id: contributionId,
    summary: `Aportación revisada: ${current.data.title}`,
    changed_fields: {
      previous_status: current.data.status,
      status,
      assigned_to: payload.assigned_to ?? current.data.assigned_to,
      has_internal_notes: Boolean(internalNotes),
      has_resolution_summary: Boolean(resolutionSummary),
    },
  })
  if (audit.error) console.error('[Hilo Cofrade] No se pudo auditar la revisión de la aportación', audit.error)

  revalidatePath('/panel')
  revalidatePath('/panel/aportaciones')
  redirect(`/panel/aportaciones?id=${contributionId}&saved=reviewed`)
}


// ─── Colabora general: corregir, aceptar y rechazar desde la bandeja ───

function backTo(contributionId, saved) {
  revalidatePath('/panel')
  revalidatePath('/panel/aportaciones')
  redirect(`/panel/aportaciones?id=${contributionId}&saved=${saved}`)
}

async function loadForEdit(supabase, contributionId) {
  if (!UUID_PATTERN.test(contributionId)) throw new Error('La aportación no es válida.')
  let current = await supabase.from('contributions').select('id, title, status, entity_id, category, payload').eq('id', contributionId).maybeSingle()
  if (current.error && isMissingCategoryColumn(current.error)) {
    current = await supabase.from('contributions').select('id, title, status, entity_id').eq('id', contributionId).maybeSingle()
  }
  if (current.error || !current.data) throw new Error('La aportación ya no está disponible.')
  return current.data
}

// El editor corrige la ficha vinculada y los campos de la categoría; título,
// explicación y payload se recomponen con la misma definición del formulario.
export async function updateContributionContentAction(formData) {
  const user = await requirePanelEditor()
  const contributionId = value(formData, 'contribution_id')
  const supabase = await createClient()
  const current = await loadForEdit(supabase, contributionId)
  const category = contributionCategory(value(formData, 'category') || current.category || '')
  if (!category) throw new Error('Esta aportación no tiene categoría: corrígela con las notas internas.')

  formData.set('category', category.key)
  const composed = composeCategoryContribution((name) => formData.get(name), { today: '' })
  if (composed.error) throw new Error(composed.error)

  let entityId = null
  if (composed.entity?.id) {
    const entity = await supabase.from('entities').select('id, entity_type, name').eq('id', composed.entity.id).in('entity_type', category.entity?.kinds || []).neq('status', 'archived').maybeSingle()
    if (entity.error || !entity.data) throw new Error('La ficha elegida no existe o no corresponde a esta categoría.')
    entityId = entity.data.id
    composed.entity = { id: entity.data.id, kind: entity.data.entity_type, name: entity.data.name }
  }

  const base = { title: composed.title, description: composed.description, entity_id: entityId, contribution_type: composed.contributionType }
  let updated = await supabase.from('contributions').update({ ...base, category: composed.category, payload: contributionPayload(composed) }).eq('id', contributionId).select('id').single()
  if (updated.error && isMissingCategoryColumn(updated.error)) {
    updated = await supabase.from('contributions').update(base).eq('id', contributionId).select('id').single()
  }
  if (updated.error) throw new Error(`No se pudo corregir la aportación: ${updated.error.message}`)

  const audit = await supabase.from('audit_log').insert({
    actor_user_id: user.id, actor_label: user.name, action_type: 'update', object_type: 'contribution', object_id: contributionId,
    summary: `Aportación corregida en la bandeja: ${composed.title}`,
    changed_fields: { category: composed.category, entity_id: entityId, fields: Object.keys(composed.fields) },
  })
  if (audit.error) console.error('[Hilo Cofrade] No se pudo auditar la corrección de la aportación', audit.error)
  backTo(contributionId, 'corrected')
}

// Aceptar y vincular a la ficha (música, patrimonio, correcciones, fotos):
// el editor incorpora el dato en la ficha con su editor habitual.
export async function acceptContributionToEntityAction(formData) {
  const user = await requirePanelEditor()
  const contributionId = value(formData, 'contribution_id')
  const supabase = await createClient()
  const current = await loadForEdit(supabase, contributionId)
  if (!current.entity_id) throw new Error('Vincula antes la aportación a una ficha (corrige la ficha en esta misma pantalla).')
  const linked = await linkContributionToObject(supabase, user, contributionId, {
    type: 'entity',
    id: current.entity_id,
    status: formData.has('applied') ? 'applied' : 'accepted',
    summary: value(formData, 'resolution_summary') || 'Aceptada y vinculada a su ficha.',
  })
  if (!linked) throw new Error('No se pudo vincular la aportación.')
  backTo(contributionId, 'accepted')
}

export async function rejectContributionAction(formData) {
  const user = await requirePanelEditor()
  const contributionId = value(formData, 'contribution_id')
  const reason = value(formData, 'reason').slice(0, 2000)
  const supabase = await createClient()
  const current = await loadForEdit(supabase, contributionId)
  const now = new Date().toISOString()
  const updated = await supabase.from('contributions').update({
    status: 'rejected',
    resolution_summary: reason || 'Rechazada en la revisión editorial.',
    reviewed_by: user.id, reviewed_at: now, resolved_at: now,
  }).eq('id', contributionId).select('id').single()
  if (updated.error) throw new Error(`No se pudo rechazar la aportación: ${updated.error.message}`)
  await supabase.from('contribution_attachments').update({ status: 'rejected', reviewed_at: now }).eq('contribution_id', contributionId).eq('status', 'quarantined')
  const audit = await supabase.from('audit_log').insert({
    actor_user_id: user.id, actor_label: user.name, action_type: 'update', object_type: 'contribution', object_id: contributionId,
    summary: `Aportación rechazada: ${current.title}`, changed_fields: { previous_status: current.status, status: 'rejected', has_reason: Boolean(reason) },
  })
  if (audit.error) console.error('[Hilo Cofrade] No se pudo auditar el rechazo de la aportación', audit.error)
  backTo(contributionId, 'rejected')
}
