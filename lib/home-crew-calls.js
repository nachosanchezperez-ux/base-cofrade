// Igualás y ensayos en la portada: las próximas convocatorias de cuadrilla en
// filas compactas (fecha, hora, paso, hermandad y capataz), con acceso al
// calendario completo. Modelo pequeño y serializable, sin consultas propias:
// parte del directorio ya cacheado de /igualas-y-ensayos.

import { homeAgendaDateParts, homeAgendaTimeParts } from './home-agenda-now.js'
import { itemColor } from './home-agenda-types.js'
import { dateTimeFormat } from './intl-format.js'

export const HOME_CREW_CALL_LIMIT = 4
export const HOME_CREW_CALENDAR_DAYS = 14
export const HOME_CREW_CALENDAR_HREF = '/igualas-y-ensayos'

function madridToday(now = new Date()) {
  return dateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(now)
}

function daysBetween(today, date) {
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000)
}

export function homeCrewUrgency(date, today) {
  if (!date || date < today) return ''
  const days = daysBetween(today, date)
  if (days === 0) return 'Hoy'
  if (days === 1) return 'Mañana'
  if (days <= 7) return `En ${days} días`
  return ''
}

function lowerFirst(value = '') {
  return value ? `${value.charAt(0).toLocaleLowerCase('es')}${value.slice(1)}` : ''
}

// «Igualá», «Igualá y mudá», «Igualá, mudá y retranqueo».
function joinTypes(labels = []) {
  const parts = labels.map((label, index) => (index ? lowerFirst(label) : label))
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0] || ''
}

// «Paso de palio de María Santísima…» → «Palio»; varios pasos → «Misterio y palio».
export function crewStepLabel(steps = []) {
  const labels = []
  for (const step of Array.isArray(steps) ? steps : []) {
    const name = String(step?.name || '')
    const label = /palio/i.test(name) ? 'palio'
      : /misterio/i.test(name) ? 'misterio'
      : /cruz de gu[ií]a/i.test(name) ? 'cruz de guía'
      : /(nuestra se[ñn]ora|mar[ií]a sant[ií]sima|santa mar[ií]a|virgen)/i.test(name) ? 'Virgen'
      : /(cristo|crucificado|nazareno|se[ñn]or(?![a-zñ])|jes[uú]s)/i.test(name) ? 'Cristo'
      : ''
    if (label && !labels.includes(label)) labels.push(label)
  }
  const text = labels.length > 1 ? `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}` : labels[0] || ''
  return text ? `${text.charAt(0).toLocaleUpperCase('es')}${text.slice(1)}` : ''
}

// Solo lo que la portada pinta: se guarda en la caché de la Home.
export function compactCrewEvent(event = {}) {
  const primaryAgent = (event.agents || []).find((item) => item.isPrimary) || (event.agents || [])[0] || null
  return {
    id: event.id,
    title: event.title || '',
    href: event.detailHref || HOME_CREW_CALENDAR_HREF,
    date: event.date || '',
    startTime: event.startTime || '',
    endTime: event.endTime || '',
    timeText: event.timeText || '',
    eventTypeLabel: event.eventTypeLabel || '',
    eventStatus: event.eventStatus || 'announced',
    brotherhoodId: event.brotherhoodId || '',
    brotherhoodName: event.brotherhoodName || '',
    municipality: event.municipality || '',
    step: crewStepLabel(event.steps),
    place: event.placeName || event.locationText || '',
    agent: primaryAgent ? { name: primaryAgent.name, roleName: primaryAgent.roleName || 'Capataz' } : null,
  }
}

// Una igualá seguida de su mudá o retranqueo «a continuación» es una sola cita
// para el costalero: se agrupan por Hermandad y día y se suman los tipos.
function groupSameCall(events) {
  const groups = []
  const byKey = new Map()
  for (const event of events) {
    const key = `${event.brotherhoodId || event.id}|${event.date}`
    const group = byKey.get(key)
    if (group) {
      group.extraTypes.push(event.eventTypeLabel)
      continue
    }
    const next = { event, extraTypes: [] }
    byKey.set(key, next)
    groups.push(next)
  }
  return groups
}

function madridMinutes(now = new Date()) {
  const [hour, minute] = dateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now).split(':').map(Number)
  return (hour * 60) + minute
}

function clockMinutes(value = '') {
  const match = String(value).match(/^([01]?\d|2[0-3]):([0-5]\d)/)
  return match ? (Number(match[1]) * 60) + Number(match[2]) : null
}

// Convocatoria de hoy ya pasada: con hora de fin, cuando termina; si no, cuando
// empieza (mismo criterio que la pestaña «Hoy» de la Agenda). Sin hora, se queda.
export function isCrewCallOver(event = {}, now = new Date()) {
  if (event.date !== madridToday(now)) return false
  const minutes = madridMinutes(now)
  const end = clockMinutes(event.endTime)
  if (end !== null) return minutes >= end
  const start = clockMinutes(event.startTime)
  return start !== null && minutes > start
}

function addDays(key, amount) {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

// Dos semanas desde el lunes de la actual: cuántas convocatorias hay cada día.
export function crewCalendar(groups = [], today = '') {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7
  const start = addDays(today, -weekday)
  const counts = new Map()
  for (const { event } of groups) counts.set(event.date, (counts.get(event.date) || 0) + 1)
  return Array.from({ length: HOME_CREW_CALENDAR_DAYS }, (_, index) => {
    const date = addDays(start, index)
    const isPast = date < today
    return { date, day: Number(date.slice(8, 10)), count: isPast ? 0 : counts.get(date) || 0, isToday: date === today, isPast }
  })
}

export function buildHomeCrewCalls(events = [], { now = new Date(), today = madridToday(now), limit = HOME_CREW_CALL_LIMIT, colorsById = new Map(), upcomingDates = [] } = {}) {
  const upcoming = events
    .filter((item) => item?.date && item.date >= today && item.eventStatus !== 'cancelled')
    .sort((a, b) => a.date.localeCompare(b.date)
      || Number(!a.startTime) - Number(!b.startTime)
      || String(a.startTime).localeCompare(String(b.startTime)))

  // Se agrupa antes de descartar: si la igualá de hoy ya pasó, su mudá
  // «a continuación» (sin hora propia) se va con ella.
  const groups = groupSameCall(upcoming).filter(({ event }) => !isCrewCallOver(event, now))
  if (!groups.length) return null
  const cards = groups.slice(0, limit).map(({ event, extraTypes }) => {
    const types = [...new Set([event.eventTypeLabel, ...extraTypes].filter(Boolean))]
    return {
      key: event.id,
      href: event.href,
      title: event.title,
      date: event.date,
      dateParts: homeAgendaDateParts(event.date),
      time: homeAgendaTimeParts(event),
      urgency: homeCrewUrgency(event.date, today),
      isPostponed: event.eventStatus === 'postponed',
      organizer: event.brotherhoodName,
      agent: event.agent ? `${event.agent.roleName}: ${event.agent.name}` : '',
      municipality: event.municipality,
      place: event.place || '',
      step: event.step || '',
      color: itemColor(event, colorsById),
      type: joinTypes(types),
    }
  })

  return {
    cards,
    calendar: crewCalendar(groups, today),
    // La caché de la portada guarda solo 40 convocatorias: el total sale de las
    // fechas de todas (no canceladas), como «Próximas» en /igualas-y-ensayos.
    total: Math.max(groups.length, upcomingDates.filter((date) => date && date >= today).length),
    href: HOME_CREW_CALENDAR_HREF,
  }
}
