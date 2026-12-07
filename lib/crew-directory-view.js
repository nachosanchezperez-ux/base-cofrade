import { dateTimeFormat } from './intl-format.js'
// Igualás y ensayos, fase C (#igualas-fase-c): calendario de dos semanas,
// meses con «ver más» y nombres cortos de Paso. Módulo puro (node --test).

export const CREW_MONTH_PREVIEW = 6
const CALENDAR_DAYS = 14

function addDays(key, amount) {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function madridDateKey(now = new Date()) {
  return dateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

// Dos semanas desde el lunes de esta semana, con las convocatorias de cada día
// (sin las suspendidas).
export function crewTwoWeekCalendar(events = [], today = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return []
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7
  const start = addDays(today, -weekday)
  const counts = new Map()
  for (const event of Array.isArray(events) ? events : []) {
    if (!event?.date || ['cancelled', 'suspended'].includes(event.eventStatus)) continue
    counts.set(event.date, (counts.get(event.date) || 0) + 1)
  }
  return Array.from({ length: CALENDAR_DAYS }, (_, index) => {
    const date = addDays(start, index)
    const isPast = date < today
    return { date, day: Number(date.slice(8, 10)), count: isPast ? 0 : counts.get(date) || 0, isToday: date === today, isPast }
  })
}

// «Paso de palio de María Santísima de la Paz» → «Palio». La Hermandad ya va en
// la tarjeta; si el nombre no dice de qué Paso se trata, se deja entero.
export function shortCrewStepName(name = '') {
  const text = String(name || '').trim()
  if (/palio/i.test(text)) return 'Palio'
  if (/misterio/i.test(text)) return 'Misterio'
  if (/cruz de gu[ií]a/i.test(text)) return 'Cruz de guía'
  if (/^(?:paso|andas)\b/i.test(text)) {
    if (/(nuestra se[ñn]ora|mar[ií]a sant[ií]sima|santa mar[ií]a|virgen|divina pastora|inmaculada)/i.test(text)) return 'Paso de Virgen'
    if (/(cristo|crucificado|nazareno|se[ñn]or(?![a-zñ])|jes[uú]s)/i.test(text)) return 'Paso de Cristo'
  }
  return text
}

// Cada mes enseña las primeras convocatorias y un «ver más»; con filtros, o si
// el mes está abierto, todas.
export function previewMonthGroups(groups = [], { expanded = new Set(), showAll = false, limit = CREW_MONTH_PREVIEW } = {}) {
  return groups.map((group) => {
    const open = showAll || expanded.has(group.key) || group.items.length <= limit + 1
    return { ...group, shown: open ? group.items : group.items.slice(0, limit), hidden: open ? 0 : group.items.length - limit }
  })
}
