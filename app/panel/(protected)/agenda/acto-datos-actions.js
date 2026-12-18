'use server'

import { revalidatePath } from 'next/cache'
import { panelEditor } from '@/lib/panel/front-auth'
import { revalidateAgendaPhotos } from '@/lib/panel/revalidate-agenda'
import { revalidatePublication } from '@/lib/panel/revalidate-publication'
import { scheduleChangePayload } from '@/lib/panel/schedule-change-core'
import { agendaActChanges, agendaActDays, AGENDA_ACT_STATUSES, firstTimeOf, normalizeAgendaActFields } from '@/lib/agenda-act-quick-edit'
import { createClient } from '@/lib/supabase/server'

// Datos de un acto de la Agenda cambiados desde la web con la sesión del Panel
// (HC-AGENDA-LAPIZ-02): cultos (convocatoria y horario de cada día),
// conciertos y salidas. Mismas reglas que el Panel: perfil de editor, versión
// para no pisar un cambio ajeno, motivo y fuente al cambiar fecha o estado, y
// auditoría. Sin redirecciones: la hoja enseña el aviso.

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const TYPES = new Set(['cult', 'concert', 'outing'])

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se han podido guardar los datos. Inténtalo de nuevo.'
}

function assertTarget(type, id) {
  if (!TYPES.has(type)) throw new Error('Este acto no se puede editar desde aquí.')
  if (!UUID_PATTERN.test(String(id || ''))) throw new Error('Acto no válido.')
}

async function placeName(supabase, placeId) {
  if (!placeId) return ''
  const place = await supabase.from('places').select('name').eq('id', placeId).maybeSingle()
  return place.data?.name || ''
}

async function loadRecord(supabase, type, id) {
  if (type === 'cult') {
    const occurrence = await supabase
      .from('cult_occurrences')
      .select('id, cult_id, title_override, description_override, start_date, end_date, place_id, event_status, schedule_change, updated_at, cults(id, title, cult_type, place_id, place_text, description, brotherhood_entity_id)')
      .eq('id', id)
      .maybeSingle()
    if (occurrence.error) throw new Error('No se pudo cargar el culto.')
    if (!occurrence.data) throw new Error('El culto no existe.')
    const days = await supabase
      .from('cult_occurrence_days')
      .select('id, celebration_date, time_text, start_time, day_number')
      .eq('cult_occurrence_id', id)
      .order('celebration_date', { ascending: true })
    if (days.error) throw new Error('No se pudo cargar el horario del culto.')
    const cult = occurrence.data.cults || {}
    const placeId = occurrence.data.place_id || cult.place_id || ''
    return {
      record: occurrence.data,
      days: days.data || [],
      brotherhoodId: cult.brotherhood_entity_id || '',
      fields: {
        title: occurrence.data.title_override || cult.title || '',
        description: occurrence.data.description_override || cult.description || '',
        date: occurrence.data.start_date || '',
        endDate: occurrence.data.end_date || '',
        status: occurrence.data.event_status || 'announced',
        placeId: occurrence.data.place_id || '',
        placeName: (await placeName(supabase, placeId)) || cult.place_text || '',
        timeText: '',
        startTime: '',
        endTime: '',
      },
    }
  }
  if (type === 'concert') {
    const event = await supabase
      .from('events')
      .select('entity_id, event_date, start_time, end_time, time_text, place_id, location_text, event_status, description, public_notes, schedule_change, updated_at, brotherhood_entity_id, event_category, entities!inner(id, name)')
      .eq('entity_id', id)
      .eq('event_category', 'concert')
      .maybeSingle()
    if (event.error) throw new Error('No se pudo cargar el concierto.')
    if (!event.data) throw new Error('El concierto no existe.')
    return {
      record: event.data,
      days: [],
      brotherhoodId: event.data.brotherhood_entity_id || '',
      fields: {
        title: event.data.entities?.name || '',
        description: event.data.description || '',
        date: event.data.event_date || '',
        endDate: '',
        status: event.data.event_status || 'announced',
        placeId: event.data.place_id || '',
        placeName: (await placeName(supabase, event.data.place_id)) || event.data.location_text || '',
        timeText: event.data.time_text || '',
        startTime: event.data.start_time ? String(event.data.start_time).slice(0, 5) : '',
        endTime: event.data.end_time ? String(event.data.end_time).slice(0, 5) : '',
      },
    }
  }
  const outing = await supabase
    .from('outings')
    .select('id, title, outing_date, return_date, departure_time, return_time, description, event_status, origin_place_id, origin_text, schedule_change, updated_at, brotherhood_entity_id, character')
    .eq('id', id)
    .maybeSingle()
  if (outing.error) throw new Error('No se pudo cargar la salida.')
  if (!outing.data) throw new Error('La salida no existe.')
  return {
    record: outing.data,
    days: [],
    brotherhoodId: outing.data.brotherhood_entity_id || '',
    fields: {
      title: outing.data.title || '',
      description: outing.data.description || '',
      date: outing.data.outing_date || '',
      endDate: outing.data.return_date || '',
      status: outing.data.event_status || 'announced',
      placeId: outing.data.origin_place_id || '',
      placeName: (await placeName(supabase, outing.data.origin_place_id)) || outing.data.origin_text || '',
      timeText: '',
      startTime: outing.data.departure_time ? String(outing.data.departure_time).slice(0, 5) : '',
      endTime: outing.data.return_time ? String(outing.data.return_time).slice(0, 5) : '',
    },
  }
}

function panelHref(type, context) {
  if (type === 'concert') return `/panel/conciertos/${context.record.entity_id}`
  if (type === 'outing') {
    if (context.record.character === 'extraordinary') return `/panel/extraordinarias/${context.record.id}`
    return context.brotherhoodId ? `/panel/hermandades/${context.brotherhoodId}/salidas` : '/panel/agenda/extraordinarios'
  }
  return context.brotherhoodId ? `/panel/hermandades/${context.brotherhoodId}/cultos` : '/panel'
}

export async function loadAgendaActQuickAction(type, id) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    assertTarget(type, id)
    const supabase = await createClient()
    const context = await loadRecord(supabase, type, id)
    return {
      context: {
        canEdit: auth.canEdit,
        type,
        id,
        version: context.record.updated_at || '',
        fields: context.fields,
        days: agendaActDays(context.fields.date, context.fields.endDate, context.days),
        statuses: AGENDA_ACT_STATUSES,
        panelHref: panelHref(type, context),
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir el acto de la Agenda', error)
    return { error: message(error) }
  }
}

export async function searchAgendaPlacesAction(query) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return { places: [] }
  const text = String(query || '').trim().replace(/[%_,()]/g, ' ')
  if (text.length < 2) return { places: [] }
  const supabase = await createClient()
  const result = await supabase.from('places').select('id, name, municipalities(name)').ilike('name', `%${text}%`).order('name').limit(8)
  if (result.error) return { places: [] }
  return { places: (result.data || []).map((place) => ({ id: place.id, name: place.name, municipality: place.municipalities?.name || '' })) }
}

async function audit(supabase, auth, { objectType, objectId, entityId, summary, changes }) {
  const { error } = await supabase.from('audit_log').insert({
    actor_user_id: auth.user.id,
    actor_label: auth.user.name,
    action_type: 'update',
    object_type: objectType,
    object_id: objectId,
    entity_id: entityId || null,
    summary,
    changed_fields: changes,
  })
  if (error) console.error('[Hilo Cofrade] No se pudo registrar el cambio del acto', error)
}

function assertUpdated(result, what) {
  if (result.error) throw new Error(`No se pudo guardar ${what}: ${result.error.message}`)
  if (!result.data?.length) throw new Error('El acto cambió desde que abriste la hoja, o tu perfil no puede editarlo. Recarga y vuelve a intentarlo.')
}

function refresh(type) {
  revalidateAgendaPhotos()
  revalidatePath('/hermandades', 'layout')
  revalidatePath('/calendario', 'layout')
  revalidatePath('/', 'page')
  revalidatePublication(type === 'cult' ? ['culto'] : type === 'concert' ? ['concierto'] : ['procesion', 'extraordinaria'])
}

// formData: type, id, version, fields_json (los campos de la hoja), days_json
// (horario por día en cultos) y, si cambia la fecha o el estado, los campos de
// revisión que pide el Panel (schedule_*).
export async function saveAgendaActQuickAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const type = String(formData.get('type') || '')
    const id = String(formData.get('id') || '')
    assertTarget(type, id)
    const supabase = await createClient()
    const context = await loadRecord(supabase, type, id)
    const version = String(formData.get('version') || '')
    if (context.record.updated_at && version !== context.record.updated_at) throw new Error('El acto cambió desde que abriste la hoja. Recarga y revisa de nuevo.')

    const next = normalizeAgendaActFields(JSON.parse(String(formData.get('fields_json') || '{}')), context.fields, type)
    const changes = agendaActChanges(context.fields, next)
    const requestedDays = type === 'cult' ? JSON.parse(String(formData.get('days_json') || '[]')) : []
    const currentDays = agendaActDays(context.fields.date, context.fields.endDate, context.days)
    const dayChanges = (Array.isArray(requestedDays) ? requestedDays : [])
      .map((day) => ({ date: String(day?.date || ''), timeText: String(day?.timeText || '').trim().slice(0, 300) }))
      .filter((day) => {
        const current = currentDays.find((entry) => entry.date === day.date)
        return current && current.timeText !== day.timeText
      })
    if (!Object.keys(changes).length && !dayChanges.length) return { saved: true, unchanged: true, message: 'No había cambios.' }

    // Fecha o estado: la misma revisión (motivo, fuente) que en el Panel.
    const dateField = type === 'cult' ? 'start_date' : type === 'concert' ? 'event_date' : 'outing_date'
    const endField = type === 'cult' ? 'end_date' : 'return_date'
    const review = new FormData()
    for (const [key, value] of formData.entries()) if (key.startsWith('schedule_')) review.set(key, value)
    if (type !== 'concert') review.set(endField, next.endDate || '')
    const schedule = scheduleChangePayload(review, context.record, next.date, next.status, dateField)

    const placeChanged = Object.hasOwn(changes, 'placeId') || Object.hasOwn(changes, 'placeName')
    let saved
    if (type === 'cult') {
      const payload = {
        ...schedule,
        ...(Object.hasOwn(changes, 'title') ? { title_override: next.title || null } : {}),
        ...(Object.hasOwn(changes, 'description') ? { description_override: next.description || null } : {}),
        ...(Object.hasOwn(changes, 'date') ? { start_date: next.date } : {}),
        ...(Object.hasOwn(changes, 'endDate') ? { end_date: next.endDate || null } : {}),
        ...(Object.hasOwn(changes, 'status') ? { event_status: next.status } : {}),
        ...(placeChanged && next.placeId ? { place_id: next.placeId } : {}),
      }
      if (Object.keys(payload).length) {
        saved = await supabase.from('cult_occurrences').update(payload).eq('id', id).eq('updated_at', context.record.updated_at).select('id')
        assertUpdated(saved, 'el culto')
      }
      for (const day of dayChanges) {
        const existing = context.days.find((entry) => entry.celebration_date === day.date)
        const startTime = firstTimeOf(day.timeText)
        if (existing) {
          const updated = await supabase.from('cult_occurrence_days').update({ time_text: day.timeText || null, start_time: startTime }).eq('id', existing.id).select('id')
          assertUpdated(updated, `el horario del ${day.date}`)
        } else if (day.timeText) {
          const index = currentDays.findIndex((entry) => entry.date === day.date)
          const inserted = await supabase.from('cult_occurrence_days').insert({ cult_occurrence_id: id, celebration_date: day.date, time_text: day.timeText, start_time: startTime, day_number: index + 1 }).select('id')
          assertUpdated(inserted, `el horario del ${day.date}`)
        }
      }
    } else if (type === 'concert') {
      const payload = {
        ...schedule,
        ...(Object.hasOwn(changes, 'description') ? { description: next.description || null } : {}),
        ...(Object.hasOwn(changes, 'date') ? { event_date: next.date } : {}),
        ...(Object.hasOwn(changes, 'status') ? { event_status: next.status } : {}),
        ...(Object.hasOwn(changes, 'timeText') ? { time_text: next.timeText || null } : {}),
        ...(Object.hasOwn(changes, 'startTime') ? { start_time: next.startTime || null } : {}),
        ...(Object.hasOwn(changes, 'endTime') ? { end_time: next.endTime || null } : {}),
        ...(placeChanged ? (next.placeId ? { place_id: next.placeId } : { location_text: next.placeName || null }) : {}),
      }
      if (Object.keys(payload).length) {
        saved = await supabase.from('events').update(payload).eq('entity_id', id).eq('updated_at', context.record.updated_at).select('entity_id')
        assertUpdated(saved, 'el concierto')
      }
      if (Object.hasOwn(changes, 'title') && next.title) {
        const renamed = await supabase.from('entities').update({ name: next.title }).eq('id', id).select('id')
        assertUpdated(renamed, 'el título')
      }
    } else {
      const payload = {
        ...schedule,
        ...(Object.hasOwn(changes, 'title') && next.title ? { title: next.title } : {}),
        ...(Object.hasOwn(changes, 'description') ? { description: next.description || null } : {}),
        ...(Object.hasOwn(changes, 'date') ? { outing_date: next.date } : {}),
        ...(Object.hasOwn(changes, 'endDate') ? { return_date: next.endDate || null } : {}),
        ...(Object.hasOwn(changes, 'status') ? { event_status: next.status } : {}),
        ...(Object.hasOwn(changes, 'startTime') ? { departure_time: next.startTime || null } : {}),
        ...(Object.hasOwn(changes, 'endTime') ? { return_time: next.endTime || null } : {}),
        ...(placeChanged ? (next.placeId ? { origin_place_id: next.placeId } : { origin_text: next.placeName || null }) : {}),
      }
      if (Object.keys(payload).length) {
        saved = await supabase.from('outings').update(payload).eq('id', id).eq('updated_at', context.record.updated_at).select('id')
        assertUpdated(saved, 'la salida')
      }
    }

    await audit(supabase, auth, {
      objectType: type === 'cult' ? 'cult_occurrence' : type === 'concert' ? 'event' : 'outing',
      objectId: id,
      entityId: type === 'concert' ? id : context.brotherhoodId,
      summary: `Datos cambiados desde la Agenda: ${next.title || context.fields.title}`,
      changes: {
        source: 'front_agenda_act_data',
        changes,
        days: dayChanges,
        previous: Object.fromEntries(Object.keys(changes).map((key) => [key, context.fields[key]])),
        ...(schedule.schedule_change ? { schedule_change: schedule.schedule_change } : {}),
      },
    })
    try { refresh(type) } catch (error) { console.error('[Hilo Cofrade] Datos guardados, pero no se pudo revalidar toda la navegación', error) }
    return { saved: true, message: 'Datos guardados. La Agenda se actualiza en unos segundos.' }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudieron guardar los datos del acto', error)
    return { error: message(error) }
  }
}
