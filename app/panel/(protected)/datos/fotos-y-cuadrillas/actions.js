'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { requirePanelEditor } from '@/lib/panel/auth'
import { writeAudit } from '@/lib/panel/relation-actions'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'
import { createClient } from '@/lib/supabase/server'
import { CERTIFIER_TABLES } from '@/lib/integrity/certifier/tables'
import { buildMediaCrewPlan, buildMediaIndex, isUsablePhoto } from '@/lib/integrity/certifier/media-crews'
import { madridToday } from '@/lib/integrity/model'
import { isUuid, planCoverLink } from '@/lib/crew-photo-edit'

// HC-MEDIA-AUTO-01 · aplicar a un toque las propuestas de «Fotos y cuadrillas».
//
// Cada acción vuelve a leer los datos de esa convocatoria o de ese Paso y
// recalcula la propuesta con el mismo módulo que la generó: si algo ha cambiado
// desde que se abrió la página (otro capataz, otra portada, derechos…), no
// guarda nada. Nunca se borra ni se sube ningún archivo.

const PAGE = '/panel/datos/fotos-y-cuadrillas'

function back(params, anchor) {
  const query = new URLSearchParams(params).toString()
  redirect(`${PAGE}?${query}#${anchor}`)
}

function rows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function friendly(error) {
  const text = error instanceof Error ? error.message : String(error || '')
  if (/crew_event_link_publication_invalid/.test(text)) return 'La convocatoria o la persona no están publicadas.'
  if (/row-level security|permission/i.test(text)) return 'Tu perfil no puede publicar este cambio.'
  return text.slice(0, 240) || 'No se ha podido guardar.'
}

function refreshCrew({ eventSlug = '', brotherhoodSlug = '', stepSlug = '' } = {}) {
  revalidateTag('public-crew-events', { expire: 0 })
  revalidateTag('public-brotherhood-detail', { expire: 0 })
  revalidateAgendaPhotos()
  revalidatePath('/igualas-y-ensayos')
  if (eventSlug) revalidatePath(`/igualas-y-ensayos/${eventSlug}`)
  if (brotherhoodSlug) revalidatePath(`/hermandades/${brotherhoodSlug}`)
  if (stepSlug) revalidatePath(`/pasos/${stepSlug}`)
  revalidatePath('/panel/igualas-y-ensayos')
  revalidatePath(PAGE)
}

// ---------------------------------------------------------------------------
// Capataz propuesto
// ---------------------------------------------------------------------------

export async function assignProposedForemanAction(formData) {
  const user = await requirePanelEditor()
  const eventId = String(formData.get('event_id') || '')
  const agentId = String(formData.get('agent_id') || '')
  if (!isUuid(eventId) || !isUuid(agentId)) back({ error: 'Propuesta no válida.' }, 'capataces')

  let outcome
  try {
    const supabase = await createClient()
    const columns = CERTIFIER_TABLES
    const [events, callSteps, callAgents] = await Promise.all([
      supabase.from('events').select(columns.events).eq('entity_id', eventId).eq('event_category', 'crew_call').then((result) => rows(result, 'No se pudo leer la convocatoria')),
      supabase.from('crew_event_steps').select(columns.crew_event_steps).eq('event_entity_id', eventId).then((result) => rows(result, 'No se pudieron leer los Pasos')),
      supabase.from('crew_event_agents').select(columns.crew_event_agents).eq('event_entity_id', eventId).then((result) => rows(result, 'No se pudieron leer los capataces')),
    ])
    if (!events.length) throw new Error('La convocatoria ya no existe.')
    const stepIds = [...new Set(callSteps.map((row) => row.step_entity_id))]
    const [periods, brotherhoodSteps] = stepIds.length
      ? await Promise.all([
        supabase.from('step_personnel_periods').select(columns.step_personnel_periods).in('step_entity_id', stepIds).then((result) => rows(result, 'No se pudieron leer los periodos del Paso')),
        supabase.from('brotherhood_steps').select(columns.brotherhood_steps).in('step_entity_id', stepIds).then((result) => rows(result, 'No se pudo leer la Hermandad del Paso')),
      ])
      : [[], []]
    const entityIds = [...new Set([eventId, events[0].brotherhood_entity_id, ...stepIds, ...periods.map((row) => row.agent_entity_id), ...callAgents.map((row) => row.agent_entity_id)].filter(Boolean))]
    const entities = rows(await supabase.from('entities').select(columns.entities).in('id', entityIds), 'No se pudieron leer las fichas')

    // Misma regla que la propuesta mostrada: capataz vigente único del Paso.
    const plan = buildMediaCrewPlan({
      entities, events, crew_event_steps: callSteps, crew_event_agents: callAgents,
      step_personnel_periods: periods, brotherhood_steps: brotherhoodSteps,
    }, { today: madridToday() })
    const call = plan.callById.get(eventId)
    const proposal = call?.staff.proposals.find((item) => item.agentId === agentId)
    if (!proposal) throw new Error(call?.staff.status === 'assigned' ? 'La convocatoria ya tiene capataz.' : 'La propuesta ya no es válida: revisa la convocatoria.')

    const active = callAgents.filter((row) => row.status !== 'archived')
    const insert = await supabase.from('crew_event_agents').insert({
      event_entity_id: eventId,
      agent_entity_id: agentId,
      role_name: proposal.role,
      is_primary: active.length === 0,
      sort_order: active.length,
      status: 'published',
    }).select('id').single()
    if (insert.error) throw new Error(insert.error.message)

    await writeAudit(supabase, user, {
      action_type: 'create',
      object_type: 'crew_event_agent',
      object_id: insert.data.id,
      entity_id: eventId,
      summary: `Capataz propuesto asignado: ${proposal.agentName} en ${call.name}`,
      changed_fields: { source: 'hc-media-auto-01', agent_entity_id: agentId, role_name: proposal.role, step_entity_id: proposal.stepId, period_id: proposal.periodId },
    }, 'la asignación del capataz')

    const slugOf = (id) => entities.find((item) => item.id === id)?.slug || ''
    try { refreshCrew({ eventSlug: slugOf(eventId), brotherhoodSlug: slugOf(events[0].brotherhood_entity_id) }) } catch (error) { console.error('[Hilo Cofrade] Capataz guardado, pero no se pudo revalidar todo', error) }
    outcome = { aplicado: `${proposal.agentName} · ${call.name}` }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo asignar el capataz propuesto', error)
    outcome = { error: friendly(error) }
  }
  back(outcome, 'capataces')
}

// ---------------------------------------------------------------------------
// Foto ya subida → portada del Paso (una sola subida, varias fichas)
// ---------------------------------------------------------------------------

export async function applyPhotoReuseAction(formData) {
  const user = await requirePanelEditor()
  const stepId = String(formData.get('step_id') || '')
  const assetId = String(formData.get('asset_id') || '')
  const sourceLinkId = String(formData.get('source_link_id') || '')
  if (![stepId, assetId, sourceLinkId].every(isUuid)) back({ error: 'Propuesta no válida.' }, 'fotos')

  let outcome
  try {
    const supabase = await createClient()
    const columns = CERTIFIER_TABLES
    const [stepRows, stepLinks, sourceRows] = await Promise.all([
      supabase.from('entities').select(columns.entities).eq('id', stepId).eq('entity_type', 'step').then((result) => rows(result, 'No se pudo leer el Paso')),
      supabase.from('entity_media').select(columns.entity_media).eq('entity_id', stepId).then((result) => rows(result, 'No se pudieron leer las fotos del Paso')),
      supabase.from('entity_media').select(columns.entity_media).eq('id', sourceLinkId).then((result) => rows(result, 'No se pudo leer la foto de origen')),
    ])
    const step = stepRows[0]
    const source = sourceRows[0]
    if (!step || step.status === 'archived') throw new Error('El Paso ya no está disponible.')
    if (!source || source.media_asset_id !== assetId) throw new Error('La foto de origen ha cambiado.')

    // La foto de origen es la de una convocatoria de ese Paso, o ya está en su galería.
    if (source.entity_id !== stepId) {
      const link = rows(await supabase.from('crew_event_steps').select('id').eq('event_entity_id', source.entity_id).eq('step_entity_id', stepId).eq('status', 'published'), 'No se pudo comprobar la convocatoria')
      if (!link.length || !source.is_cover || source.fit_mode === 'contain') throw new Error('Esa foto no es la de una convocatoria de este Paso.')
    }

    const assetIds = [...new Set([assetId, ...stepLinks.map((link) => link.media_asset_id)])]
    const assets = rows(await supabase.from('media_assets').select(columns.media_assets).in('id', assetIds), 'No se pudieron leer los archivos')
    const asset = assets.find((item) => item.id === assetId)
    if (!isUsablePhoto(asset)) throw new Error('La foto no tiene autorización suficiente para publicarse.')

    const index = buildMediaIndex({ entities: [step], entity_media: stepLinks, media_assets: assets })
    if (index.coverPhoto(stepId)) throw new Error('El Paso ya tiene portada.')
    if (index.coverLink(stepId)) throw new Error('El Paso tiene una portada sin derechos: revísala en Multimedia antes de sustituirla.')

    const plan = planCoverLink(stepLinks, { mediaAssetId: assetId })
    const framing = {
      fit_mode: source.fit_mode === 'auto' ? 'auto' : 'cover',
      focus_x: source.focus_x ?? 50,
      focus_y: source.focus_y ?? 50,
      mobile_focus_x: source.mobile_focus_x ?? null,
      mobile_focus_y: source.mobile_focus_y ?? null,
    }
    const saved = plan.action === 'update'
      ? await supabase.from('entity_media').update({ is_cover: true, sort_order: 0, ...(plan.linkId === source.id ? {} : framing) }).eq('id', plan.linkId).eq('entity_id', stepId).select('id').single()
      : await supabase.from('entity_media').insert({ entity_id: stepId, media_asset_id: assetId, relation_type: 'cover', is_cover: true, sort_order: 0, ...framing }).select('id').single()
    if (saved.error) throw new Error(saved.error.message)

    await writeAudit(supabase, user, {
      action_type: plan.action === 'update' ? 'update' : 'create',
      object_type: 'entity_media',
      object_id: saved.data.id,
      entity_id: stepId,
      summary: `Foto reutilizada como portada del Paso: ${step.name}`,
      changed_fields: { source: 'hc-media-auto-01', media_asset_id: assetId, from_link_id: sourceLinkId, reused_link: plan.action === 'update' },
    }, 'la reutilización de la foto')

    try { refreshCrew({ stepSlug: step.slug || '' }) } catch (error) { console.error('[Hilo Cofrade] Foto guardada, pero no se pudo revalidar todo', error) }
    outcome = { aplicado: `Portada de ${step.name}` }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo reutilizar la foto', error)
    outcome = { error: friendly(error) }
  }
  back(outcome, 'fotos')
}
