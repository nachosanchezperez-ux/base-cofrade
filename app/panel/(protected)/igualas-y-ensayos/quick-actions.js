'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import {
  crewScheduleChange,
  isUuid,
  normalizeQuickEvent,
  planAgentChanges,
  quickEventChanges,
} from '@/lib/crew-quick-edit'
import { panelEditor } from '@/lib/panel/front-auth'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'
import { revalidatePublication } from '@/lib/panel/revalidate-publication'
import { createClient } from '@/lib/supabase/server'

// Edición rápida de una igualá desde la web (#igualas-edicion-rapida): estado,
// fecha, horario, lugar, localidad, capataces, indicaciones y notas. Guarda
// solo lo que cambia, registra la edición y refresca calendario, Agenda,
// portada y ficha de la Hermandad. El resto de la ficha sigue en el Panel.

function rows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function friendly(error) {
  const text = error instanceof Error ? error.message : ''
  if (/Indica motivo y fuente/i.test(text)) return 'Indica el motivo y el enlace donde se anunció el cambio.'
  if (/Conserva la fecha anterior/i.test(text)) return 'Al aplazar se conserva la fecha anunciada; cámbiala cuando haya nueva fecha.'
  if (/crew_event_published_brotherhood_required/.test(text)) return 'La Hermandad debe estar publicada.'
  return text || 'No se ha podido guardar. Inténtalo de nuevo.'
}

async function loadEvent(supabase, eventId) {
  if (!isUuid(eventId)) throw new Error('Convocatoria no válida.')
  const [entityResult, eventResult] = await Promise.all([
    supabase.from('entities').select('id, name, slug, status').eq('id', eventId).eq('entity_type', 'event').maybeSingle(),
    supabase.from('events').select('*').eq('entity_id', eventId).eq('event_category', 'crew_call').maybeSingle(),
  ])
  if (entityResult.error || eventResult.error) throw new Error('No se pudo cargar la convocatoria.')
  if (!entityResult.data || !eventResult.data) throw new Error('La convocatoria no existe.')
  return { entity: entityResult.data, event: eventResult.data }
}

async function loadAgentLinks(supabase, eventId) {
  return rows(
    await supabase
      .from('crew_event_agents')
      .select('id, agent_entity_id, role_name, is_primary, sort_order, status')
      .eq('event_entity_id', eventId)
      .neq('status', 'archived')
      .order('sort_order'),
    'No se pudieron cargar los capataces',
  )
}

export async function loadCrewEventQuickAction(eventId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { entity, event } = await loadEvent(supabase, String(eventId || ''))
    const [links, municipalities, brotherhood] = await Promise.all([
      loadAgentLinks(supabase, entity.id),
      supabase.from('municipalities').select('id, name').eq('province', 'Sevilla').order('name').then((result) => rows(result, 'No se pudieron cargar las localidades')),
      event.brotherhood_entity_id
        ? supabase.from('entities').select('name, slug').eq('id', event.brotherhood_entity_id).maybeSingle().then((result) => result.data)
        : null,
    ])
    const agentIds = links.map((link) => link.agent_entity_id)
    const agents = agentIds.length
      ? rows(await supabase.from('entities').select('id, name, status').in('id', agentIds), 'No se pudieron cargar los capataces')
      : []
    const agentById = new Map(agents.map((item) => [item.id, item]))
    return {
      context: {
        canEdit: auth.canEdit,
        event: { id: entity.id, name: entity.name, slug: entity.slug || '', brotherhoodName: brotherhood?.name || '' },
        version: event.updated_at || '',
        fields: {
          event_status: event.event_status || 'announced',
          event_date: event.event_date || '',
          start_time: String(event.start_time || '').slice(0, 5),
          end_time: String(event.end_time || '').slice(0, 5),
          time_text: event.time_text || '',
          location_text: event.location_text || '',
          municipality_id: event.municipality_id || '',
          requirements: event.requirements || '',
          public_notes: event.public_notes || '',
        },
        lastChange: event.schedule_change?.reason ? { reason: event.schedule_change.reason, sourceUrl: event.schedule_change.sourceUrl || '' } : null,
        agents: links.map((link) => ({
          agentId: link.agent_entity_id,
          name: agentById.get(link.agent_entity_id)?.name || 'Persona sin nombre',
          isPublished: agentById.get(link.agent_entity_id)?.status === 'published',
          role: link.role_name || 'Capataz',
        })),
        municipalities,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la edición rápida de la convocatoria', error)
    return { error: friendly(error) }
  }
}

// Buscador de capataces ya registrados (sin tildes ni mayúsculas).
export async function searchCrewAgentsAction(query) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return { results: [] }
  const term = String(query || '').trim().replace(/[%_,()]/g, ' ').slice(0, 60)
  if (term.length < 2) return { results: [] }
  const supabase = await createClient()
  const result = await supabase
    .from('entities')
    .select('id, name, status')
    .eq('entity_type', 'agent')
    .neq('status', 'archived')
    .ilike('name', `%${term.split(/\s+/).join('%')}%`)
    .order('name')
    .limit(8)
  if (result.error) return { results: [] }
  return { results: (result.data || []).map((item) => ({ id: item.id, name: item.name, isPublished: item.status === 'published' })) }
}

function refresh({ entity, brotherhoodSlug }) {
  revalidateTag('public-crew-events', { expire: 0 })
  revalidateTag('public-brotherhood-detail', { expire: 0 })
  // HC-PUBLISH-AUTO-01: portada, ficha del Paso y guías municipales.
  revalidatePublication(['iguala'])
  revalidateAgendaPhotos()
  revalidatePath('/igualas-y-ensayos')
  if (entity.slug) revalidatePath(`/igualas-y-ensayos/${entity.slug}`)
  if (brotherhoodSlug) revalidatePath(`/hermandades/${brotherhoodSlug}`)
  revalidatePath('/panel/igualas-y-ensayos')
  revalidatePath(`/panel/igualas-y-ensayos/${entity.id}`)
}

export async function saveCrewEventQuickAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  const supabase = await createClient()
  try {
    const { entity, event } = await loadEvent(supabase, String(formData.get('event_id') || ''))
    if (String(formData.get('version') || '') !== String(event.updated_at || '')) {
      throw new Error('La convocatoria ha cambiado desde que la abriste. Ciérrala y vuelve a abrirla.')
    }
    const input = Object.fromEntries(['event_status', 'event_date', 'start_time', 'end_time', 'time_text', 'location_text', 'municipality_id', 'requirements', 'public_notes'].map((name) => [name, formData.get(name)]))
    const next = normalizeQuickEvent(input, event)
    const changes = quickEventChanges(event, next)
    const schedule = crewScheduleChange(event, changes, { reason: formData.get('schedule_reason'), sourceUrl: formData.get('schedule_source') })
    if (changes.municipality_id) {
      const place = await supabase.from('municipalities').select('id').eq('id', changes.municipality_id).eq('province', 'Sevilla').maybeSingle()
      if (place.error || !place.data) throw new Error('La localidad no es de la provincia de Sevilla.')
    }

    let desired = []
    try { desired = JSON.parse(String(formData.get('agents') || '[]')) } catch { throw new Error('Lista de capataces no válida.') }
    if (!Array.isArray(desired) || desired.length > 12) throw new Error('Lista de capataces no válida.')
    const links = await loadAgentLinks(supabase, entity.id)
    const plan = planAgentChanges(links, desired)
    if (plan.insert.length) {
      const ids = plan.insert.map((item) => item.agent_entity_id)
      const found = rows(await supabase.from('entities').select('id').eq('entity_type', 'agent').neq('status', 'archived').in('id', ids), 'No se pudieron comprobar los capataces')
      if (found.length !== ids.length) throw new Error('Algún capataz elegido ya no está disponible.')
    }

    const update = { ...changes, ...schedule.payload }
    const touchedEvent = Object.keys(update).length > 0
    const touchedAgents = plan.insert.length + plan.update.length + plan.archive.length > 0
    if (!touchedEvent && !touchedAgents) return { saved: true, unchanged: true, message: 'No había cambios.' }

    if (touchedEvent) {
      const result = await supabase.from('events').update(update).eq('entity_id', entity.id).eq('event_category', 'crew_call').eq('updated_at', event.updated_at).select('entity_id')
      if (result.error) throw new Error(result.error.message)
      if (!result.data?.length) throw new Error('La convocatoria ha cambiado desde que la abriste. Ciérrala y vuelve a abrirla.')
    }

    const agentErrors = []
    for (const id of plan.archive) {
      const result = await supabase.from('crew_event_agents').update({ status: 'archived' }).eq('id', id).eq('event_entity_id', entity.id)
      if (result.error) agentErrors.push(result.error.message)
    }
    for (const { id, ...payload } of plan.update) {
      const result = await supabase.from('crew_event_agents').update(payload).eq('id', id).eq('event_entity_id', entity.id)
      if (result.error) agentErrors.push(result.error.message)
    }
    if (plan.insert.length) {
      const result = await supabase.from('crew_event_agents').insert(plan.insert.map((item) => ({ ...item, event_entity_id: entity.id, status: 'published' })))
      if (result.error) agentErrors.push(result.error.message)
    }

    const before = Object.fromEntries(Object.keys(update).map((key) => [key, event[key] ?? null]))
    const { error: auditError } = await supabase.from('audit_log').insert({
      actor_user_id: auth.user.id,
      actor_label: auth.user.name,
      action_type: 'update',
      object_type: 'crew_event',
      object_id: entity.id,
      entity_id: entity.id,
      summary: `Edición rápida desde la web: ${entity.name}`,
      changed_fields: { source: 'front_quick_edit', before, after: update, agents: plan },
    })
    if (auditError) console.error('[Hilo Cofrade] No se pudo registrar la edición rápida', auditError)

    const brotherhoodSlug = event.brotherhood_entity_id
      ? (await supabase.from('entities').select('slug').eq('id', event.brotherhood_entity_id).maybeSingle()).data?.slug
      : ''
    try { refresh({ entity, brotherhoodSlug }) } catch (error) { console.error('[Hilo Cofrade] Edición guardada, pero no se pudo revalidar toda la navegación', error) }

    if (agentErrors.length) {
      return { error: touchedEvent ? 'Se guardaron los datos de la cita, pero no los capataces. Revísalos en el Panel.' : 'No se pudieron guardar los capataces.' }
    }
    const rescheduled = schedule.status === 'rescheduled' && Object.hasOwn(changes, 'event_date')
    return { saved: true, message: rescheduled ? 'Guardado. La cita aparece con nueva fecha.' : 'Guardado.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar la edición rápida', error)
    return { error: friendly(error) }
  }
}
