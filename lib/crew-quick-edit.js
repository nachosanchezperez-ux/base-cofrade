// Edición rápida de una igualá desde la web (#igualas-edicion-rapida).
// Módulo puro (node --test): solo los campos que cambian a menudo (estado,
// fecha, horario, lugar, localidad, capataces, indicaciones y notas). Título,
// slug, Hermandad, Pasos y estado editorial siguen en el Panel.
//
// Respeta el control de aplazamientos de la base de datos
// (track_event_schedule_change): cambiar la fecha deja la cita «reprogramada»
// y, como aplazar, suspender o cancelar, exige motivo y fuente HTTP(S).

export const QUICK_EVENT_STATUSES = Object.freeze({
  announced: 'Convocada',
  rescheduled: 'Nueva fecha',
  postponed: 'Aplazada',
  suspended: 'Suspendida',
  cancelled: 'Cancelada',
  held: 'Celebrada',
})

// Estados que pueden elegirse a mano; «Nueva fecha» llega al cambiar la fecha.
export const PICKABLE_EVENT_STATUSES = ['announced', 'postponed', 'suspended', 'cancelled', 'held']
export const AGENT_ROLE_SUGGESTIONS = ['Capataz', 'Capataz general', 'Segundo capataz', 'Auxiliar', 'Contraguía']
const SOURCED_STATUSES = new Set(['postponed', 'rescheduled', 'cancelled', 'suspended'])
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const TEXT_LIMITS = { time_text: 120, location_text: 240, requirements: 1500, public_notes: 1500 }

export const QUICK_FIELDS = ['event_status', 'event_date', 'start_time', 'end_time', 'time_text', 'location_text', 'municipality_id', 'requirements', 'public_notes']

function text(value, limit) {
  const clean = String(value ?? '').replace(/\r\n/g, '\n').trim()
  if (clean.length > limit) throw new Error(`El texto supera ${limit} caracteres.`)
  return clean || null
}

function time(value, label) {
  const clean = String(value ?? '').trim().slice(0, 5)
  if (!clean) return null
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) throw new Error(`La hora ${label} no es válida.`)
  return clean
}

export function isUuid(value) {
  return UUID_PATTERN.test(String(value || ''))
}

// Normaliza lo que llega del formulario. `current` es la fila actual de
// events: un estado que no se puede elegir a mano («Nueva fecha») se conserva.
export function normalizeQuickEvent(input = {}, current = {}) {
  const status = String(input.event_status || current.event_status || 'announced')
  const keepsCurrent = status === current.event_status
  if (!Object.hasOwn(QUICK_EVENT_STATUSES, status) || (!PICKABLE_EVENT_STATUSES.includes(status) && !keepsCurrent)) {
    throw new Error('Estado de la cita no válido.')
  }
  const date = String(input.event_date || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw new Error('La fecha no es válida.')
  const start = time(input.start_time, 'inicial')
  const end = time(input.end_time, 'final')
  if (start && end && end < start) throw new Error('La hora final no puede ser anterior a la inicial.')
  const municipality = String(input.municipality_id || '').trim()
  if (municipality && !isUuid(municipality)) throw new Error('Localidad no válida.')
  return {
    event_status: status,
    event_date: date,
    start_time: start,
    end_time: end,
    time_text: text(input.time_text, TEXT_LIMITS.time_text),
    location_text: text(input.location_text, TEXT_LIMITS.location_text),
    municipality_id: municipality || null,
    requirements: text(input.requirements, TEXT_LIMITS.requirements),
    public_notes: text(input.public_notes, TEXT_LIMITS.public_notes),
  }
}

function comparable(field, value) {
  if (value === undefined || value === null || value === '') return null
  return field.endsWith('_time') ? String(value).slice(0, 5) : String(value)
}

// Solo los campos que de verdad cambian: no se reescribe lo demás.
export function quickEventChanges(current = {}, next = {}) {
  const changes = {}
  for (const field of QUICK_FIELDS) {
    if (comparable(field, current[field]) !== comparable(field, next[field])) changes[field] = next[field]
  }
  return changes
}

// Motivo y fuente para el control de aplazamientos. Devuelve también el estado
// con el que quedará la cita, para avisar antes de guardar.
export function scheduleOutcome(current = {}, changes = {}) {
  const dateChanged = Object.hasOwn(changes, 'event_date') && Boolean(current.event_date)
  const statusChanged = Object.hasOwn(changes, 'event_status')
  let status = changes.event_status || current.event_status || 'announced'
  if (dateChanged && ['announced', 'postponed', 'rescheduled'].includes(status)) status = 'rescheduled'
  const needsSource = (dateChanged || statusChanged || status !== (current.event_status || 'announced')) && SOURCED_STATUSES.has(status)
  return { status, needsSource, dateChanged }
}

export function crewScheduleChange(current = {}, changes = {}, { reason = '', sourceUrl = '' } = {}) {
  const { status, needsSource } = scheduleOutcome(current, changes)
  if (!needsSource) return { status, needsSource: false, payload: {} }
  const cleanReason = String(reason || '').trim()
  const cleanSource = String(sourceUrl || '').trim()
  let url = null
  try { url = new URL(cleanSource) } catch {}
  if (!cleanReason || !url || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Indica el motivo y el enlace donde se anunció el cambio (web o redes de la Hermandad).')
  }
  const previous = current.schedule_change && typeof current.schedule_change === 'object' ? current.schedule_change : {}
  return {
    status,
    needsSource: true,
    payload: { event_status: status, schedule_change: { ...previous, reason: cleanReason.slice(0, 500), sourceUrl: cleanSource.slice(0, 500) } },
  }
}

// Capataces: lista deseada en orden (el primero es el principal) frente a las
// relaciones vigentes. Se archivan las retiradas, nunca se borran.
export function planAgentChanges(currentLinks = [], desired = []) {
  const seen = new Set()
  const wanted = []
  for (const item of desired) {
    const agentId = String(item?.agentId || '')
    if (!isUuid(agentId) || seen.has(agentId)) continue
    seen.add(agentId)
    const role = String(item?.role || '').trim().slice(0, 80) || 'Capataz'
    wanted.push({ agentId, role })
  }
  const byAgent = new Map(currentLinks.map((link) => [link.agent_entity_id, link]))
  const insert = []
  const update = []
  wanted.forEach((item, index) => {
    const isPrimary = index === 0
    const link = byAgent.get(item.agentId)
    if (!link) { insert.push({ agent_entity_id: item.agentId, role_name: item.role, is_primary: isPrimary, sort_order: index }); return }
    if (link.role_name !== item.role || Boolean(link.is_primary) !== isPrimary || Number(link.sort_order || 0) !== index || link.status !== 'published') {
      update.push({ id: link.id, role_name: item.role, is_primary: isPrimary, sort_order: index, status: 'published' })
    }
  })
  const archive = currentLinks.filter((link) => !seen.has(link.agent_entity_id)).map((link) => link.id)
  return { insert, update, archive }
}
