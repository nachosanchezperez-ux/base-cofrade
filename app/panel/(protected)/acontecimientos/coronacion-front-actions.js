'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { panelEditor } from '@/lib/panel/front-auth'
import { EVENT_STATUS_LABELS } from '@/lib/panel/events'
import { createClient } from '@/lib/supabase/server'
import {
  CORONATION_EDITABLE_TYPES,
  CORONATION_PROCESS_TYPE,
  classifyCoronation,
  isCoronationProcess,
} from '@/lib/virgenes-coronadas'

// Edición rápida de una coronación desde /virgenes-coronadas con la sesión del
// Panel abierta (#coronadas-lapiz). Toca solo lo que cambia a menudo: tipo,
// estado, fecha, lugar y prelado. Todo se guarda en el mismo acontecimiento
// (`events`) y en sus relaciones (`entity_relations officiated_by`): no hay
// tablas nuevas ni copias. Quitar un prelado archiva la relación; nada se borra.
// «Anunciar la coronación» (desde una imagen en trámite) crea un acontecimiento
// nuevo y conserva el del expediente como historia. Todo queda en audit_log.

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const LIMITS = { event_date_text: 120, location_text: 200 }

function message(error) {
  return error instanceof Error && error.message ? error.message : 'No se han podido guardar los cambios. Inténtalo de nuevo.'
}

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function parseJson(formData, name, fallback) {
  try {
    const value = JSON.parse(String(formData.get(name) || ''))
    return value ?? fallback
  } catch {
    return fallback
  }
}

function slugify(input) {
  return String(input || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

function assertUuid(value, label) {
  const candidate = String(value || '')
  if (!UUID_PATTERN.test(candidate)) throw new Error(`${label} no válido.`)
  return candidate
}

function validDate(value) {
  const candidate = String(value || '').trim()
  if (!candidate) return null
  if (!DATE_PATTERN.test(candidate) || Number.isNaN(Date.parse(`${candidate}T12:00:00Z`))) throw new Error('La fecha no es válida.')
  return candidate
}

// Normaliza lo que llega del formulario. Un tipo fuera de la lista solo se
// acepta si es el que ya tenía el acto (para no romper tipos históricos).
function normalizeFields(raw = {}, currentType = '') {
  const type = text(raw.event_type, 120)
  if (!CORONATION_EDITABLE_TYPES.includes(type) && type !== currentType) throw new Error('El tipo de acto no es válido.')
  const status = text(raw.event_status, 30)
  if (!Object.hasOwn(EVENT_STATUS_LABELS, status)) throw new Error('El estado del acto no es válido.')
  return {
    event_type: type,
    event_status: status,
    event_date: validDate(raw.event_date),
    event_date_text: text(raw.event_date_text, LIMITS.event_date_text) || null,
    location_text: text(raw.location_text, LIMITS.location_text) || null,
  }
}

function fieldsOf(event = {}) {
  return {
    event_type: event.event_type || '',
    event_status: event.event_status || 'announced',
    event_date: event.event_date || null,
    event_date_text: event.event_date_text || null,
    location_text: event.location_text || null,
  }
}

function changedFields(before, after) {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => (before[key] ?? null) !== (value ?? null)))
}

async function audit(supabase, user, entry) {
  const { error } = await supabase.from('audit_log').insert({ actor_user_id: user.id, actor_label: user.name, ...entry })
  if (error) console.error('[Hilo Cofrade] No se pudo registrar la edición de la coronación', error)
}

async function loadEvent(supabase, eventId) {
  const id = assertUuid(eventId, 'Acontecimiento')
  const [entity, event] = await Promise.all([
    supabase.from('entities').select('id, name, slug, status').eq('id', id).eq('entity_type', 'event').maybeSingle(),
    supabase.from('events').select('entity_id, event_type, event_status, event_date, event_date_text, location_text, brotherhood_entity_id, municipality_id, event_category').eq('entity_id', id).maybeSingle(),
  ])
  if (entity.error || event.error) throw new Error('No se pudo cargar el acontecimiento.')
  if (!entity.data || !event.data) throw new Error('El acontecimiento no existe.')
  const row = { ...event.data, name: entity.data.name }
  if (!classifyCoronation(row) && !isCoronationProcess(row)) throw new Error('Este acontecimiento no es una coronación.')
  return { entity: entity.data, event: event.data }
}

async function loadRelations(supabase, eventId) {
  const result = await supabase
    .from('entity_relations')
    .select('id, relation_type, target_entity_id, status')
    .eq('source_entity_id', eventId)
    .in('relation_type', ['involves', 'officiated_by'])
    .neq('status', 'archived')
  if (result.error) throw new Error('No se pudieron leer las relaciones del acontecimiento.')
  const rows = result.data || []
  const ids = [...new Set(rows.map((row) => row.target_entity_id).filter(Boolean))]
  const targets = ids.length
    ? await supabase.from('entities').select('id, entity_type, name, slug, status').in('id', ids)
    : { data: [], error: null }
  if (targets.error) throw new Error('No se pudieron leer las entidades relacionadas.')
  const byId = new Map((targets.data || []).map((row) => [row.id, row]))
  return rows.map((row) => ({ ...row, target: byId.get(row.target_entity_id) || null })).filter((row) => row.target)
}

async function refresh(supabase, eventId, targetIds = []) {
  revalidateTag('virgenes-coronadas', { expire: 0 })
  revalidatePath('/virgenes-coronadas')
  revalidatePath('/panel/acontecimientos')
  revalidatePath(`/panel/acontecimientos/${eventId}`)
  const ids = [...new Set(targetIds.filter(Boolean))]
  if (!ids.length) return
  const result = await supabase.from('entities').select('entity_type, slug').in('id', ids)
  for (const entity of result.data || []) {
    if (!entity.slug) continue
    if (entity.entity_type === 'agent') revalidatePath(`/autores/${entity.slug}`)
    if (entity.entity_type === 'image') revalidatePath(`/imagenes/${entity.slug}`)
    if (entity.entity_type === 'brotherhood') revalidatePath(`/hermandades/${entity.slug}`)
  }
}

export async function loadCoronationQuickAction(eventId) {
  const auth = await panelEditor({ editing: false })
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    const { entity, event } = await loadEvent(supabase, eventId)
    const relations = await loadRelations(supabase, entity.id)
    const image = relations.find((row) => row.relation_type === 'involves' && row.target.entity_type === 'image')?.target || null
    return {
      context: {
        canEdit: auth.canEdit,
        eventId: entity.id,
        name: entity.name,
        imageName: image?.name || '',
        isProcess: isCoronationProcess({ ...event, name: entity.name }) && !classifyCoronation({ ...event, name: entity.name }),
        fields: fieldsOf(event),
        types: CORONATION_EDITABLE_TYPES.includes(event.event_type) ? CORONATION_EDITABLE_TYPES : [event.event_type, ...CORONATION_EDITABLE_TYPES],
        statuses: Object.entries(EVENT_STATUS_LABELS).map(([value, label]) => ({ value, label })),
        officiants: relations
          .filter((row) => row.relation_type === 'officiated_by' && row.target.entity_type === 'agent')
          .map((row) => ({ relationId: row.id, id: row.target.id, name: row.target.name, isPublished: row.target.status === 'published' })),
        panelHref: `/panel/acontecimientos/${entity.id}`,
      },
    }
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo abrir la coronación', error)
    return { error: message(error) }
  }
}

async function addOfficiants(supabase, eventId, agentIds, existing = []) {
  const wanted = [...new Set(agentIds.map((id) => assertUuid(id, 'Prelado')))].filter((id) => !existing.includes(id))
  if (!wanted.length) return []
  const agents = await supabase.from('entities').select('id, entity_type, status').in('id', wanted)
  if (agents.error) throw new Error('No se pudieron comprobar los prelados.')
  const valid = (agents.data || []).filter((row) => row.entity_type === 'agent' && row.status !== 'archived').map((row) => row.id)
  if (valid.length !== wanted.length) throw new Error('«Ofició o presidió» solo puede enlazar con una persona de Agentes.')
  const insert = await supabase.from('entity_relations').insert(valid.map((id) => ({
    source_entity_id: eventId,
    relation_type: 'officiated_by',
    target_entity_id: id,
    status: 'published',
    notes: 'Prelado que impuso la corona',
  }))).select('id, target_entity_id')
  if (insert.error) throw new Error(`No se pudo guardar el prelado: ${insert.error.message}`)
  return insert.data || []
}

async function saveEdit(supabase, user, formData) {
  const { entity, event } = await loadEvent(supabase, formData.get('event_id'))
  const before = fieldsOf(event)
  const after = normalizeFields(parseJson(formData, 'fields', {}), event.event_type)
  const changes = changedFields(before, after)
  const relations = await loadRelations(supabase, entity.id)
  const current = relations.filter((row) => row.relation_type === 'officiated_by')
  const removals = parseJson(formData, 'removals', []).map((id) => assertUuid(id, 'Relación'))
  const removable = removals.filter((id) => current.some((row) => row.id === id))
  const additions = parseJson(formData, 'additions', [])

  if (!Object.keys(changes).length && !removable.length && !additions.length) return { unchanged: true, message: 'Sin cambios.' }

  if (Object.keys(changes).length) {
    const update = await supabase.from('events').update(changes).eq('entity_id', entity.id)
    if (update.error) throw new Error(`No se pudo guardar el acto: ${update.error.message}`)
  }
  if (removable.length) {
    const archive = await supabase.from('entity_relations').update({ status: 'archived' }).in('id', removable).eq('source_entity_id', entity.id)
    if (archive.error) throw new Error(`No se pudo quitar el prelado: ${archive.error.message}`)
  }
  const keep = current.filter((row) => !removable.includes(row.id)).map((row) => row.target_entity_id)
  const added = await addOfficiants(supabase, entity.id, additions, keep)

  await audit(supabase, user, {
    action_type: 'update',
    object_type: 'event',
    object_id: entity.id,
    entity_id: entity.id,
    summary: `Coronación editada desde la web: ${entity.name}`,
    changed_fields: {
      origin: 'virgenes-coronadas',
      before: Object.fromEntries(Object.keys(changes).map((key) => [key, before[key]])),
      after: changes,
      officiants_archived: removable,
      officiants_added: added.map((row) => row.target_entity_id),
    },
  })
  await refresh(supabase, entity.id, relations.map((row) => row.target_entity_id).concat(added.map((row) => row.target_entity_id)))
  return { message: 'Guardado.' }
}

// Nueva coronación anunciada para una imagen en trámite: copia la imagen, la
// hermandad y el municipio del expediente, que se queda como está.
async function saveAnnounce(supabase, user, formData) {
  const base = await loadEvent(supabase, formData.get('event_id'))
  const fields = normalizeFields(parseJson(formData, 'fields', {}))
  if (fields.event_type === CORONATION_PROCESS_TYPE) throw new Error('Elige el tipo de coronación que se ha anunciado.')
  if (!fields.event_date && !fields.event_date_text) throw new Error('Indica la fecha anunciada (o al menos el año).')
  const relations = await loadRelations(supabase, base.entity.id)
  const image = relations.find((row) => row.relation_type === 'involves' && row.target.entity_type === 'image')?.target
  if (!image) throw new Error('El expediente no está enlazado con ninguna imagen.')
  const brotherhoodRelation = relations.find((row) => row.relation_type === 'involves' && row.target.entity_type === 'brotherhood')

  const year = (fields.event_date || String(fields.event_date_text || '').match(/\b(1[89]\d{2}|20\d{2})\b/)?.[0] || '').slice(0, 4)
  const name = `${fields.event_type} de ${image.name}`
  const baseSlug = slugify([fields.event_type, image.slug || image.name, year].filter(Boolean).join('-')).slice(0, 110)
  const taken = await supabase.from('entities').select('slug').like('slug', `${baseSlug}%`)
  if (taken.error) throw new Error('No se pudo comprobar el nombre del acontecimiento.')
  const used = new Set((taken.data || []).map((row) => row.slug))
  let slug = baseSlug
  for (let index = 2; used.has(slug); index += 1) slug = `${baseSlug}-${index}`

  const id = randomUUID()
  const entityInsert = await supabase.from('entities').insert({ id, entity_type: 'event', name, slug, status: 'published' })
  if (entityInsert.error) throw new Error(`No se pudo crear la coronación: ${entityInsert.error.message}`)
  const eventPayload = {
    entity_id: id,
    event_category: base.event.event_category || 'historical',
    ...fields,
    brotherhood_entity_id: base.event.brotherhood_entity_id || brotherhoodRelation?.target_entity_id || null,
    municipality_id: base.event.municipality_id || null,
    description: `${name}.`,
  }
  const eventInsert = await supabase.from('events').insert(eventPayload)
  if (eventInsert.error) {
    await supabase.from('entities').delete().eq('id', id)
    throw new Error(`No se pudo crear la coronación: ${eventInsert.error.message}`)
  }
  const links = [{ source_entity_id: id, relation_type: 'involves', target_entity_id: image.id, status: 'published', notes: 'Imagen coronada' }]
  if (brotherhoodRelation) links.push({ source_entity_id: id, relation_type: 'involves', target_entity_id: brotherhoodRelation.target_entity_id, status: 'published', notes: null })
  const relationInsert = await supabase.from('entity_relations').insert(links)
  if (relationInsert.error) throw new Error(`La coronación se creó, pero no se pudo enlazar con la imagen: ${relationInsert.error.message}`)
  const added = await addOfficiants(supabase, id, parseJson(formData, 'additions', []))

  await audit(supabase, user, {
    action_type: 'create',
    object_type: 'event',
    object_id: id,
    entity_id: id,
    summary: `Coronación anunciada desde la web: ${name}`,
    changed_fields: { origin: 'virgenes-coronadas', from_process_event: base.entity.id, event: eventPayload, officiants_added: added.map((row) => row.target_entity_id) },
  })
  await refresh(supabase, id, [image.id, brotherhoodRelation?.target_entity_id, ...added.map((row) => row.target_entity_id)])
  return { message: 'Coronación anunciada.', eventId: id }
}

export async function saveCoronationQuickAction(formData) {
  const auth = await panelEditor()
  if (auth.error) return auth
  try {
    const supabase = await createClient()
    return String(formData.get('mode') || 'edit') === 'announce'
      ? await saveAnnounce(supabase, auth.user, formData)
      : await saveEdit(supabase, auth.user, formData)
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo guardar la coronación', error)
    return { error: message(error) }
  }
}
