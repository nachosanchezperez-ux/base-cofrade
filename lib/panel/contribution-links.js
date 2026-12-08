import 'server-only'

import { isMissingCategoryColumn } from '@/lib/panel/contributions'

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const LINKED_OBJECT_TYPES = new Set(['entity', 'outing', 'cult', 'crew_event', 'heritage_update'])

// Cierra una aportación aceptada vinculándola al registro canónico en el que se
// ha incorporado (acto, culto, convocatoria o ficha). Lo llama el Panel después
// de crear ese registro: el editor no vuelve a teclear nada y la aportación
// queda trazada. Si la columna de vínculo aún no existe, se guarda el estado y
// el vínculo en el resumen.
export async function linkContributionToObject(supabase, user, contributionId, { type, id, status = 'applied', summary = '' }) {
  if (!UUID.test(String(contributionId || '')) || !LINKED_OBJECT_TYPES.has(type) || !UUID.test(String(id || ''))) return false
  const now = new Date().toISOString()
  const resolution = summary || `Incorporada al Panel (${type} ${id}).`
  const base = {
    status,
    reviewed_by: user.id,
    reviewed_at: now,
    resolved_at: now,
    resolution_summary: resolution.slice(0, 2000),
  }
  let updated = await supabase.from('contributions').update({ ...base, linked_object_type: type, linked_object_id: id }).eq('id', contributionId).select('id').maybeSingle()
  if (updated.error && isMissingCategoryColumn(updated.error)) {
    updated = await supabase.from('contributions').update(base).eq('id', contributionId).select('id').maybeSingle()
  }
  if (updated.error || !updated.data) {
    console.error('[Hilo Cofrade] No se pudo vincular la aportación', updated.error?.message || 'sin fila')
    return false
  }
  await supabase.from('contribution_attachments')
    .update({ status: 'accepted', reviewed_at: now })
    .eq('contribution_id', contributionId)
    .eq('status', 'quarantined')
  const audit = await supabase.from('audit_log').insert({
    actor_user_id: user.id,
    actor_label: user.name,
    action_type: 'update',
    object_type: 'contribution',
    object_id: contributionId,
    summary: `Aportación ${status === 'applied' ? 'incorporada' : 'aceptada'} y vinculada (${type})`,
    changed_fields: { status, linked_object_type: type, linked_object_id: id },
  })
  if (audit.error) console.error('[Hilo Cofrade] No se pudo auditar el vínculo de la aportación', audit.error.message)
  return true
}
