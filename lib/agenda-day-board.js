// Tablero del día de la Agenda (HC-AGENDA-DIA-01): Hoy, Mañana, un día de la
// semana o el fin de semana, agrupados por lo que le importa al lector:
// Destacado → Abierto ahora → Esta mañana · tarde · noche → Horario por
// confirmar. Módulo puro, sin Supabase ni alias, para probarlo con node --test.
//
// El horario sale del mismo sitio que usa el reloj de la Agenda
// (lib/agenda-clock.js): el del día en los cultos de varios días, la hora de
// salida y entrada en las procesiones o el texto de horario. Aquí se leen,
// además, los tramos («11:00–14:00 y 17:00–21:00»), para decir «Hasta las
// 14:00 · Reabre a las 17:00» en lugar de un horario de corrido.

import { CONCERT_DEFAULT_MINUTES, madridNow } from './agenda-clock.js'
import { agendaPriorityTier, isVenerationAct } from './agenda-priority.js'

// Sin hora de fin no se inventa una duración larga: se da por «en curso» una
// hora (dos horas y media en salidas, tres en conciertos, como el reloj).
const DEFAULT_MINUTES = { concerts: CONCERT_DEFAULT_MINUTES, processions: 150, transfers: 150, rosaries: 120, romeries: 180 }
const FALLBACK_MINUTES = 60
const AFTERNOON_FROM = 14 * 60
const NIGHT_FROM = 20 * 60
export const DAY_BOARD_MAX_CARDS = 6

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

const TIME = '([01]?\\d|2[0-3])[:.]([0-5]\\d)'
const RANGE = new RegExp(`${TIME}\\s*(?:h\\.?\\s*)?(?:–|—|-|a)\\s*${TIME}`, 'g')
const SINGLE = new RegExp(`(?:^|\\D)${TIME}(?=\\D|$)`, 'g')

function dateKey(value = '') {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : ''
}

export function addBoardDays(day, amount) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)
}

export function boardWeekday(day = '') {
  return WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()] || ''
}

export function formatBoardTime(minutes) {
  const value = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function toMinutes(hours, minutes) {
  return Number(hours) * 60 + Number(minutes)
}

// Tramos de un texto de horario. Los rangos son tramos de apertura
// (besamanos); varias horas sueltas («19:30 Rosario · 20:00 Misa») son pasos de
// un mismo acto: empieza en la primera y se da por terminado una hora después
// de la última.
export function parseAgendaSessions(text = '') {
  const value = String(text || '')
  const ranges = []
  for (const match of value.matchAll(RANGE)) {
    const start = toMinutes(match[1], match[2])
    let end = toMinutes(match[3], match[4])
    if (end <= start) end += 1440 // termina pasada la medianoche
    ranges.push({ start, end })
  }
  if (ranges.length) return ranges.sort((a, b) => a.start - b.start)
  const singles = [...value.matchAll(SINGLE)].map((match) => toMinutes(match[1], match[2]))
  if (!singles.length) return []
  const first = Math.min(...singles)
  const last = Math.max(...singles)
  return [{ start: first, end: last > first ? last + FALLBACK_MINUTES : null }]
}

function scheduleForDay(item, day) {
  return (Array.isArray(item.daySchedules) ? item.daySchedules : [])
    .find((entry) => dateKey(entry?.celebrationDate) === day)
}

// «Tras la misa de las 19:30» indica una referencia, no la hora de apertura.
// Conservamos el texto íntegro incluso cuando también hay una franja exacta.
function relativeSchedule(item, day) {
  if (!isVenerationAct(item)) return ''
  const source = scheduleForDay(item, day) || item
  const text = String(source.timeText || '').trim()
  // Mismas expresiones que el marcado de eventos (lib/agenda-event-jsonld.js):
  // «tras el rezo del Rosario», «al término del Triduo», «a continuación de…».
  return /^(?:tras|despu[eé]s de|al (?:terminar|finalizar|concluir|t[eé]rmino del?)|a continuaci[oó]n del?)\s+\S/i.test(text) ? text : ''
}

// Tramos del acto en un día concreto.
export function agendaDaySessions(item = {}, day = '') {
  const relative = relativeSchedule(item, day)
  if (relative) {
    // Solo los rangos independientes del acto previo son aperturas conocidas.
    const later = relative.split(/\s+y\s+|[,;·]/i).slice(1).join(' ')
    return later.match(RANGE)?.flatMap((range) => parseAgendaSessions(range)) ?? []
  }
  const schedule = scheduleForDay(item, day)
  if (schedule) {
    const fromText = parseAgendaSessions(schedule.timeText)
    if (fromText.length) return fromText
    return parseAgendaSessions(schedule.startTime)
  }
  if (item.startTime) {
    const [sh, sm] = String(item.startTime).split(':')
    const start = toMinutes(sh, sm)
    if (Number.isFinite(start)) {
      if (!item.endTime) return [{ start, end: null }]
      const [eh, em] = String(item.endTime).split(':')
      let end = toMinutes(eh, em)
      if (!Number.isFinite(end)) return [{ start, end: null }]
      if (end <= start) end += 1440
      return [{ start, end }]
    }
  }
  return parseAgendaSessions(item.timeText)
}

// Estado del acto en ese día:
//   open     → abierto o en curso (hasta cuándo y si reabre)
//   upcoming → por llegar (a qué hora y si es una reapertura)
//   ended    → ya terminado ese día
//   relative → tras otro acto, sin inicio exacto
//   unknown  → sin hora
export function agendaDayState(item = {}, day = '', now = new Date()) {
  const sessions = agendaDaySessions(item, day)
  const relative = relativeSchedule(item, day)
  if (!sessions.length && !relative) return { kind: 'unknown', sessions }
  const { today, minutes } = madridNow(now)
  const offset = daysBetween(today, day)
  if (offset < 0) return { kind: 'ended', sessions }
  if (relative && (!sessions.length || offset > 0 || minutes < sessions[0].start)) {
    const reference = parseAgendaSessions(relative.split(/\s+y\s+|[,;·]/i)[0])[0]?.start
    return { kind: 'relative', text: relative, reference, sessions }
  }
  if (offset > 0) return { kind: 'upcoming', at: sessions[0].start, reopens: false, sessions }
  const fallback = DEFAULT_MINUTES[item.category] || FALLBACK_MINUTES
  for (let index = 0; index < sessions.length; index += 1) {
    const session = sessions[index]
    const end = session.end ?? session.start + fallback
    if (minutes >= session.start && minutes < end) {
      return { kind: 'open', until: end, knownEnd: session.end !== null, reopensAt: sessions[index + 1]?.start ?? null, sessions }
    }
  }
  const next = sessions.findIndex((session) => session.start > minutes)
  if (next >= 0) return { kind: 'upcoming', at: sessions[next].start, reopens: next > 0, sessions }
  return { kind: 'ended', sessions }
}

// Aviso de urgencia: «solo hoy» en un besamanos de un día; «último día» y
// «último día mañana» en actos de varios días. Un triduo o un concierto de un
// día es lo normal y no lleva aviso.
export function agendaDayUrgency(item = {}, day = '') {
  const start = dateKey(item.date)
  const end = dateKey(item.endDate) || start
  if (!start) return ''
  if (start === end) return isVenerationAct(item) ? 'solo-hoy' : ''
  if (end === day) return 'ultimo-dia'
  if (end === addBoardDays(day, 1)) return 'ultimo-dia-manana'
  return ''
}

export const URGENCY_LABELS = { 'solo-hoy': 'Solo hoy', 'ultimo-dia': 'Último día', 'ultimo-dia-manana': 'Último día mañana' }

const OUTINGS = new Set(['processions', 'transfers', 'rosaries', 'romeries'])

export function agendaDayStatusLabel(item = {}, state = {}) {
  if (state.kind === 'relative') return state.text
  const veneration = isVenerationAct(item)
  if (state.kind === 'open') {
    if (OUTINGS.has(item.category)) return 'En la calle'
    return state.knownEnd ? `Hasta las ${formatBoardTime(state.until)}` : 'En curso'
  }
  if (state.kind === 'upcoming') {
    const time = formatBoardTime(state.at)
    if (OUTINGS.has(item.category)) return `Sale a las ${time}`
    if (veneration) return `${state.reopens ? 'Reabre' : 'Abre'} a las ${time}`
    return `A las ${time}`
  }
  if (state.kind === 'ended') return 'Terminado'
  return 'Horario por confirmar'
}

// Segunda línea: reapertura o hasta qué día dura. El aviso urgente va aparte.
export function agendaDayDetailLabel(item = {}, state = {}, day = '', urgency = '') {
  if (state.kind === 'open' && state.reopensAt !== null && state.reopensAt !== undefined) return `Reabre a las ${formatBoardTime(state.reopensAt)}`
  if (urgency) return ''
  const start = dateKey(item.date)
  const end = dateKey(item.endDate) || start
  if (!start || start === end) return ''
  const left = daysBetween(day, end)
  if (left > 0 && left < 7) return `Hasta el ${boardWeekday(end)}`
  if (left >= 7) {
    const date = new Date(`${end}T12:00:00Z`)
    return `Hasta el ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
  }
  return ''
}

function groupKey(state) {
  if (state.kind === 'open') return 'open'
  if (state.kind === 'ended') return 'ended'
  if (state.kind === 'unknown') return 'unknown'
  const at = state.kind === 'relative' ? state.reference : state.at
  if (at == null) return 'relative'
  if (at < AFTERNOON_FROM) return 'morning'
  if (at < NIGHT_FROM) return 'afternoon'
  return 'night'
}

const GROUP_ORDER = ['open', 'morning', 'afternoon', 'night', 'relative', 'unknown', 'ended']

function groupTitle(key, isToday) {
  const titles = {
    open: ['Abierto ahora', 'Abierto ahora'],
    morning: ['Esta mañana', 'Por la mañana'],
    afternoon: ['Esta tarde', 'Por la tarde'],
    night: ['Esta noche', 'Por la noche'],
    relative: ['Tras otro acto', 'Tras otro acto'],
    unknown: ['Horario por confirmar', 'Horario por confirmar'],
    ended: ['Ya celebrado', 'Ya celebrado'],
  }
  return titles[key][isToday ? 0 : 1]
}

function sortMinutes(entry) {
  const { state } = entry
  if (state.kind === 'relative') return state.reference ?? 24 * 60
  if (state.kind === 'open') return state.until
  if (state.kind === 'upcoming') return state.at
  return state.sessions?.[0]?.start ?? 24 * 60
}

export function hasBoardPhoto(item = {}) {
  return Boolean(item.imagePath) && (item.imageKind === 'photo' || item.imageKind === 'poster')
}

function hasBoardVisual(item = {}) {
  return Boolean(item.imagePath) && item.imageKind !== 'fallback'
}

// Destacado: el acto con foto que no ha terminado y que más urge (solo hoy o
// último día); después lo extraordinario y lo principal (#agenda-prioridad), lo
// que está abierto y lo más temprano. Sin foto no hay destacado.
export function pickBoardFeatured(entries = []) {
  const candidates = entries.filter((entry) => hasBoardPhoto(entry.item) && entry.state.kind !== 'ended')
  const urgencyRank = (entry) => (entry.urgency === 'solo-hoy' || entry.urgency === 'ultimo-dia' ? 0 : entry.urgency ? 1 : 2)
  const rank = (entry) => urgencyRank(entry) * 100 + (agendaPriorityTier(entry.item) + 1) * 10 + (entry.state.kind === 'open' ? 0 : 1)
  return [...candidates].sort((a, b) => rank(a) - rank(b) || sortMinutes(a) - sortMinutes(b))[0] || null
}

export function boardEntry(item = {}, day = '', now = new Date()) {
  const state = agendaDayState(item, day, now)
  const urgency = agendaDayUrgency(item, day)
  return {
    key: item.key,
    item,
    day,
    state,
    urgency,
    statusLabel: agendaDayStatusLabel(item, state),
    detailLabel: agendaDayDetailLabel(item, state, day, urgency),
  }
}

// items: los actos de ese día, ya filtrados por tipo, lugar y «Mis hermandades».
export function buildAgendaDayBoard(items = [], { day = '', now = new Date(), withFeatured = true, maxCards = DAY_BOARD_MAX_CARDS } = {}) {
  const entries = items.map((item) => boardEntry(item, day, now))
  const featured = withFeatured ? pickBoardFeatured(entries) : null
  const rest = entries.filter((entry) => entry !== featured)
  const isToday = madridNow(now).today === day
  let cardsLeft = maxCards - (featured ? 1 : 0)
  const groups = GROUP_ORDER.map((key) => {
    const groupEntries = rest
      .filter((entry) => groupKey(entry.state) === key)
      .sort((a, b) => sortMinutes(a) - sortMinutes(b) || agendaPriorityTier(a.item) - agendaPriorityTier(b.item))
    const cards = []
    const rows = []
    for (const entry of groupEntries) {
      const reopening = entry.state.kind === 'upcoming' && entry.state.reopens
      if (key !== 'ended' && hasBoardVisual(entry.item) && !reopening && cardsLeft > 0) {
        cards.push(entry)
        cardsLeft -= 1
      } else rows.push(entry)
    }
    return { key, title: groupTitle(key, isToday), cards, rows, count: groupEntries.length }
  }).filter((group) => group.count > 0)
  return { day, isToday, featured, groups, total: entries.length }
}

// Los siete días de la tira de la cabecera, desde hoy.
export function boardWeek(today = '', count = 7) {
  if (!dateKey(today)) return []
  return Array.from({ length: count }, (_, index) => {
    const day = addBoardDays(today, index)
    return { day, weekday: boardWeekday(day), number: Number(day.slice(8)) }
  })
}

// Periodo con el que abre /agenda-cofrade sin ?periodo (HC-AGENDA-DIA-02): hoy
// si aún queda algo; si no (de noche), el siguiente día de la semana con actos;
// y, si la semana está vacía, «Próximos».
export function defaultAgendaPeriod(items = [], today = '') {
  if (!dateKey(today)) return 'today'
  const spans = (item, day) => {
    const start = dateKey(item?.date)
    const end = dateKey(item?.endDate) || start
    return Boolean(start) && start <= day && end >= day
  }
  if (items.some((item) => spans(item, today))) return 'today'
  for (let offset = 1; offset < 7; offset += 1) {
    const day = addBoardDays(today, offset)
    if (items.some((item) => spans(item, day))) return offset === 1 ? 'tomorrow' : day
  }
  return 'upcoming'
}
