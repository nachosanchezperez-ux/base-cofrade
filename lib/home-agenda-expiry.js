// La portada solo propone citas que aún se pueden disfrutar. No modifica el
// archivo ni el estado editorial: calcula una ventana de presentación por petición.
import { agendaDayTimes, madridNow } from './agenda-clock.js'
import { withAgendaTemporalDay } from './agenda-temporal-display.js'
import { lastScheduleStepTime } from './procession-live-status.js'

const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
const addDay = date => new Date(Date.parse(date + 'T12:00:00Z') + 86400000).toISOString().slice(0,10)

function dayTimes(item, day) {
  const projected = withAgendaTemporalDay(item, day)
  return agendaDayTimes({ ...projected, daySchedules: [] }, day)
}

const asTime = n => n === null ? '' : String(Math.floor(n/60)).padStart(2,'0') + ':' + String(n%60).padStart(2,'0')

function normalizedDay(item, day) {
  const projected = withAgendaTemporalDay(item, day)
  const { start, end } = dayTimes(item, day)
  return { ...projected, startTime: asTime(start), endTime: asTime(end) }
}

function remainingDay(item, day, current) {
  const { start, end } = dayTimes(item, day)
  if (end !== null && (start === null || end > start)) return current < end
  // Cuando no consta entrada, un hito posterior sigue siendo una oportunidad.
  const last = lastScheduleStepTime(item)
  const lastMinutes = last ? Number(last.slice(0,2))*60 + Number(last.slice(3,5)) : null
  if (lastMinutes !== null && (start === null || lastMinutes > start)) return current < lastMinutes
  return start === null || current <= start
}

export function homePendingAgendaItem(item, now = new Date()) {
  if (!item || item.isCancelled || ['cancelled','suspended','postponed'].includes(item.eventStatus)) return null
  const { today, minutes } = madridNow(now)
  const start = item.date
  if (!validDate(start)) return item
  const last = validDate(item.endDate || item.returnDate) ? (item.endDate || item.returnDate) : start
  const normalized = { ...item, startTime: item.startTime || item.departureTime || '', endTime: item.endTime || item.returnTime || '' }
  const bounds = dayTimes(normalized, start)
  // Procesiones con regreso tras medianoche, con o sin returnDate explícita.
  if ((last === start || last === addDay(start)) && bounds.start !== null && bounds.end !== null && bounds.end < bounds.start) {
    const overnight = addDay(start)
    if (today > overnight || (today === overnight && minutes >= bounds.end)) return null
    return { ...normalizedDay(normalized, start), endDate: overnight, isUpcoming: true, isPast: false }
  }
  if (last < today) return null
  if (start > today) return item
  if (start === today && last === today) return remainingDay(normalized, today, minutes) ? normalizedDay(normalized, today) : null

  // Culto de varios días: cuando cierra hoy, la próxima fecha sigue en portada.
  const next = remainingDay(normalized, today, minutes) ? today : addDay(today)
  if (next > last) return null
  const dayItem = normalizedDay(normalized, next)
  return { ...dayItem, date: next, endDate: last, daySchedules: (item.daySchedules || []).filter(d => d.celebrationDate >= next) }
}

export function homePendingAgendaItems(items = [], now = new Date()) {
  return items.map(item => homePendingAgendaItem(item, now)).filter(Boolean)
}
