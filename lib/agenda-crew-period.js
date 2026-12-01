// Igualás y ensayos en Hoy, Mañana y Fin de semana (#agenda-rapidos). Antes esas
// páginas decían «No hay citas» con una igualá ese mismo día. Módulo puro.
import { agendaWeekendRange, addAgendaDays } from './municipality-temporal.js'
import { isCrewCallOver } from './home-crew-calls.js'

export const AGENDA_CREW_PERIODS = new Set(['today', 'tomorrow', 'weekend'])

export function crewPeriodRange(period = '', today = '') {
  if (!today) return ['', '']
  if (period === 'today') return [today, today]
  if (period === 'tomorrow') {
    const tomorrow = addAgendaDays(today, 1)
    return [tomorrow, tomorrow]
  }
  if (period === 'weekend') return agendaWeekendRange(today)
  return ['', '']
}

export function crewCallsForPeriod(events = [], { period = 'today', today = '', now = null } = {}) {
  if (!AGENDA_CREW_PERIODS.has(period)) return []
  const [start, end] = crewPeriodRange(period, today)
  if (!start) return []
  return (Array.isArray(events) ? events : [])
    .filter((event) => event?.date && event.date >= start && event.date <= end && event.eventStatus !== 'cancelled')
    .filter((event) => !now || !isCrewCallOver(event, now))
    .sort((a, b) => a.date.localeCompare(b.date)
      || Number(!a.startTime) - Number(!b.startTime)
      || String(a.startTime || '').localeCompare(String(b.startTime || '')))
    .map((event) => ({
      id: event.id,
      href: event.detailHref || '/igualas-y-ensayos',
      title: event.title,
      type: event.eventTypeLabel || 'Igualá',
      brotherhood: event.brotherhoodName || '',
      municipality: event.municipality || '',
      date: event.date,
      weekday: String(event.dateParts?.weekdayLabel || '').split(',')[0],
      time: event.timeText || event.startTime || 'Hora por confirmar',
      isPostponed: event.eventStatus === 'postponed',
    }))
}
