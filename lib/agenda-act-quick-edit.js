// Edición rápida de un acto de la Agenda desde la web (HC-AGENDA-LAPIZ-02).
// Módulo puro: lo usan la hoja (navegador) y la acción de servidor, y se prueba
// con node --test.

export const AGENDA_ACT_STATUSES = [
  ['announced', 'Anunciado'],
  ['rescheduled', 'Reprogramado'],
  ['postponed', 'Aplazado · nueva fecha por anunciar'],
  ['suspended', 'Suspendido'],
  ['cancelled', 'Cancelado'],
  ['held', 'Celebrado'],
]

const STATUS_KEYS = new Set(AGENDA_ACT_STATUSES.map(([key]) => key))
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
// Un culto se edita día a día hasta dos semanas (besamanos, quinarios, novenas).
export const MAX_EDITABLE_DAYS = 14

export const AGENDA_ACT_FIELDS = ['title', 'description', 'date', 'endDate', 'status', 'placeId', 'placeName', 'timeText', 'startTime', 'endTime']

function validDate(value) {
  if (!DATE.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

// Primera hora de un texto de horario, como la guarda la base («11:30:00»).
export function firstTimeOf(value = '') {
  const match = String(value || '').match(/(?:^|\D)([01]?\d|2[0-3])[:.]([0-5]\d)(?=\D|$)/)
  return match ? `${match[1].padStart(2, '0')}:${match[2]}:00` : null
}

// Campos que llegan de la hoja, limpios y comprobados. Lo que el tipo de acto
// no tiene se conserva como estaba.
export function normalizeAgendaActFields(input = {}, current = {}, type = 'cult') {
  const next = { ...current }
  for (const key of AGENDA_ACT_FIELDS) if (Object.hasOwn(input, key)) next[key] = input[key]
  next.title = text(next.title, 300)
  next.description = String(next.description ?? '').trim().slice(0, 4000)
  next.date = text(next.date, 10)
  next.endDate = type === 'concert' ? '' : text(next.endDate, 10)
  next.status = text(next.status, 20) || 'announced'
  next.placeId = UUID.test(String(next.placeId || '')) ? String(next.placeId) : ''
  next.placeName = text(next.placeName, 300)
  next.timeText = type === 'concert' ? text(next.timeText, 300) : ''
  next.startTime = type === 'cult' ? '' : text(next.startTime, 5)
  next.endTime = type === 'cult' ? '' : text(next.endTime, 5)

  if (!next.title) throw new Error('El acto necesita un título.')
  if (!validDate(next.date)) throw new Error('Revisa la fecha del acto.')
  if (next.endDate && (!validDate(next.endDate) || next.endDate < next.date)) throw new Error('La fecha final no puede ser anterior a la de inicio.')
  if (!STATUS_KEYS.has(next.status)) throw new Error('Estado no válido.')
  for (const key of ['startTime', 'endTime']) {
    if (next[key] && !TIME.test(next[key])) throw new Error('Escribe las horas como 19:30.')
  }
  return next
}

// Solo lo que cambia: es lo que se guarda y lo que queda en la auditoría.
export function agendaActChanges(previous = {}, next = {}) {
  const changes = {}
  for (const key of AGENDA_ACT_FIELDS) {
    if (String(previous[key] ?? '') !== String(next[key] ?? '')) changes[key] = next[key]
  }
  // El nombre del lugar acompaña al lugar elegido: no es un cambio por sí solo.
  if (Object.hasOwn(changes, 'placeName') && next.placeId && next.placeId === previous.placeId) delete changes.placeName
  return changes
}

// Días del culto con su horario, para editarlos uno a uno. Si la convocatoria
// no los tenía, se proponen vacíos entre la fecha de inicio y la final.
export function agendaActDays(start = '', end = '', rows = []) {
  if (!validDate(start)) return []
  const last = validDate(end) && end >= start ? end : start
  const byDate = new Map((rows || []).map((row) => [row.celebration_date, row]))
  const days = []
  const cursor = new Date(`${start}T12:00:00Z`)
  while (days.length < MAX_EDITABLE_DAYS) {
    const date = cursor.toISOString().slice(0, 10)
    if (date > last) break
    days.push({ date, timeText: byDate.get(date)?.time_text || '' })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return days
}

// ¿Pide revisión el cambio? Fecha, fecha final o estado, como en el Panel.
export function agendaActNeedsReview(previous = {}, next = {}) {
  return String(previous.date || '') !== String(next.date || '')
    || String(previous.endDate || '') !== String(next.endDate || '')
    || String(previous.status || '') !== String(next.status || '')
}
