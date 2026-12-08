import { getProcessionLiveState, lastScheduleStepTime } from './procession-live-status.js'
import { agendaTemporalRangeDate, withAgendaTemporalDay } from './agenda-temporal-display.js'
import { agendaSortTime, isAgendaItemOver } from './agenda-clock.js'
import { agendaPriorityTier } from './agenda-priority.js'
import { dateTimeFormat } from './intl-format.js'

// Las romerías también están «en la calle»: sin ellas, la Agenda y el destacado
// de la portada daban dos «en curso» distintos (Valme, 18/10/2026).
const LIVE_CATEGORIES = new Set(['processions', 'transfers', 'rosaries', 'romeries'])

function dateKey(value = '') {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : ''
}

function addDays(value = '', amount = 0) {
  const key = dateKey(value)
  if (!key) return ''
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + Number(amount || 0))
  return date.toISOString().slice(0, 10)
}

function weekendRange(today = '') {
  const key = dateKey(today)
  if (!key) return ['', '']
  const weekday = new Date(`${key}T12:00:00Z`).getUTCDay()
  const saturdayDistance = weekday === 0 ? -1 : weekday === 6 ? 0 : 6 - weekday
  const start = addDays(key, saturdayDistance)
  return [start, addDays(start, 1)]
}

function madridClock(now = new Date()) {
  const parts = dateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const value = (type) => parts.find((part) => part.type === type)?.value || ''
  return {
    dateKey: `${value('year')}-${value('month')}-${value('day')}`,
    minutes: (Number(value('hour')) * 60) + Number(value('minute')),
  }
}

function timeMinutes(value = '') {
  const match = String(value).match(/(?:^|\D)([01]?\d|2[0-3]):([0-5]\d)(?:\D|$)/)
  if (!match) return null
  return (Number(match[1]) * 60) + Number(match[2])
}

// Mismo criterio que la Agenda (#agenda-prioridad): dentro de cada día, primero
// besamanos, certámenes y salidas; después el resto de cultos; luego la hora.
function sortKey(item) {
  return `${item?.temporalDate || item?.date || '9999-12-31'}|${agendaPriorityTier(item || {})}|${agendaSortTime(item)}`
}

function compareItems(first, second) {
  return sortKey(first).localeCompare(sortKey(second))
}

function overlapsDay(item, day = '') {
  const start = dateKey(item?.date)
  const target = dateKey(day)
  if (!start || !target) return false
  const end = dateKey(item?.endDate) || start
  return start <= target && end >= target
}

function overlapsRange(item, start = '', end = '') {
  const itemStart = dateKey(item?.date)
  const rangeStart = dateKey(start)
  const rangeEnd = dateKey(end)
  if (!itemStart || !rangeStart || !rangeEnd) return false
  const itemEnd = dateKey(item?.endDate) || itemStart
  return itemStart <= rangeEnd && itemEnd >= rangeStart
}

function freshLiveState(item, now) {
  if (!LIVE_CATEGORIES.has(item?.category)) return item?.liveState || null
  return getProcessionLiveState({
    date: item?.date || '',
    endDate: item?.endDate || '',
    startTime: item?.startTime || '',
    endTime: item?.endTime || '',
    lastStepTime: lastScheduleStepTime(item),
  }, now)
}

function isRemainingToday(item, today, currentMinutes) {
  if (!overlapsDay(item, today)) return false
  if (item?.liveState?.state === 'done') return false
  if (item?.liveState?.isLive) return true

  const end = timeMinutes(item?.endTime)
  if (end !== null) return end >= currentMinutes

  const start = timeMinutes(item?.startTime)
  if (start !== null) return start >= currentMinutes

  const endDate = dateKey(item?.endDate)
  if (endDate && endDate > today) return true

  // Cultos sin una franja horaria única se mantienen como opción del día.
  return true
}

function periodHref(period = 'upcoming') {
  if (period === 'today') return '/agenda-cofrade/hoy'
  if (period === 'tomorrow') return '/agenda-cofrade/manana'
  if (period === 'weekend') return '/agenda-cofrade/fin-de-semana'
  return '/agenda-cofrade#agenda'
}

function phaseLabel(minutes) {
  if (minutes < 12 * 60) return 'Hoy'
  if (minutes < 20 * 60) return 'Esta tarde'
  return 'Esta noche'
}

export function buildHomeTemporalAgenda({ items = [], today = '', now = new Date() } = {}) {
  const clock = madridClock(now)
  const todayKey = dateKey(today) || clock.dateKey
  const tomorrow = addDays(todayKey, 1)
  const [weekendStart, weekendEnd] = weekendRange(todayKey)

  const normalized = (Array.isArray(items) ? items : [])
    .filter((item) => item?.isUpcoming && !item?.isCancelled)
    .map((item) => ({ ...item, liveState: freshLiveState(item, now) }))
    .filter((item) => item.liveState?.state !== 'done' && !isAgendaItemOver(item, now))
    .sort(compareItems)

  const liveItems = normalized
    .filter((item) => item.liveState?.isLive)
    .map((item) => withAgendaTemporalDay(item, todayKey))
    .sort(compareItems)
  const todayItems = normalized
    .filter((item) => overlapsDay(item, todayKey))
    .map((item) => withAgendaTemporalDay(item, todayKey))
    .sort(compareItems)
  const remainingTodayItems = todayItems
    .filter((item) => isRemainingToday(item, todayKey, clock.minutes))
    .sort(compareItems)
  const tomorrowItems = normalized
    .filter((item) => overlapsDay(item, tomorrow))
    .map((item) => withAgendaTemporalDay(item, tomorrow))
    .sort(compareItems)
  const weekendItems = normalized
    .filter((item) => overlapsRange(item, weekendStart, weekendEnd))
    .map((item) => withAgendaTemporalDay(
      item,
      agendaTemporalRangeDate(item, weekendStart, weekendEnd) || item.date
    ))
    .sort(compareItems)
  // «Próximas citas» no puede adelantar lo que «Hoy» ya da por pasado: un acto de
  // hoy cuya hora ya pasó (concierto a las 13:00 visto a las 23:00) queda fuera.
  // Mismo criterio que la pestaña Hoy (isRemainingToday).
  const closestItems = normalized
    .filter((item) => !overlapsDay(item, todayKey) || isRemainingToday(item, todayKey, clock.minutes))
    .slice(0, 3)

  let mode = 'upcoming'
  let title = 'Lo próximo en la Agenda'
  let eyebrow = 'Próximas citas'
  let focusItems = closestItems
  let href = periodHref('upcoming')

  if (liveItems.length) {
    mode = 'live'
    title = 'En la calle ahora'
    eyebrow = 'Ahora mismo'
    focusItems = liveItems.slice(0, 4)
    href = periodHref('today')
  } else if (remainingTodayItems.length) {
    mode = 'today'
    title = `${phaseLabel(clock.minutes)} en Hilo Cofrade`
    eyebrow = 'Lo que queda de hoy'
    focusItems = remainingTodayItems.slice(0, 4)
    href = periodHref('today')
  } else if (tomorrowItems.length) {
    mode = 'tomorrow'
    title = 'Mañana en Hilo Cofrade'
    eyebrow = 'Siguiente jornada'
    focusItems = tomorrowItems.slice(0, 4)
    href = periodHref('tomorrow')
  } else if (weekendItems.length) {
    mode = 'weekend'
    title = 'Este fin de semana'
    eyebrow = 'Planifica tu agenda'
    focusItems = weekendItems.slice(0, 4)
    href = periodHref('weekend')
  }

  return {
    mode,
    title,
    eyebrow,
    href,
    today: todayKey,
    tomorrow,
    weekendStart,
    weekendEnd,
    liveItems,
    todayItems,
    remainingTodayItems,
    tomorrowItems,
    weekendItems,
    closestItems,
    focusItems,
  }
}
