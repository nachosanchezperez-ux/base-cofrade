import { previousEventStartDate } from './event-schedule-change.js'
// Datos estructurados de los actos de la Agenda (#agenda-google): un Event de
// schema.org por acto, para que los buscadores entiendan las listas de la Agenda
// como eventos. Solo con datos reales del acto: sin precios, sin horas inventadas.
// Módulo puro para probarlo con node --test.
import { absoluteUrl, organizationJsonLdRef, schemaEventStatus } from './seo.js'
import { agendaItemSharePath } from './share.js'
import { agendaEventPerformers } from './agenda-event-seo.js'

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

function madridUtcOffset(date) {
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((part) => part.type === 'timeZoneName')?.value || 'GMT+00:00'
  return zone.replace('GMT', '') || '+00:00'
}

const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/
const relativeClock = /\b(?:tras|despu[eé]s de|al t[eé]rmino de|al finalizar|al concluir|a continuaci[oó]n de|por confirmar)\b/iu

function clock(value) {
  const time = text(value).slice(0, 5)
  return clockPattern.test(time) ? time : ''
}

// La hora del acto no es la de la misa que lo precede.
export function agendaEventClock(item = {}) {
  const timeText = text(item.timeText)
  if (relativeClock.test(timeText)) return ''
  const start = clock(item.startTime)
  if (start) return start
  const match = timeText.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/)
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : ''
}

function closingClock(day = {}) {
  if (relativeClock.test(text(day.timeText))) return ''
  const explicit = clock(day.endTime)
  if (explicit) return explicit
  // Solo el extremo final de una franja publicada, no la hora de otra ceremonia.
  const ranges = [...text(day.timeText).matchAll(/\b(?:[01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:h\.?\s*)?(?:[–—-]|a)\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/giu)]
  const last = ranges.at(-1)
  return last ? `${last[2].padStart(2, '0')}:${last[3]}` : ''
}

export function extraordinaryEventOrganizer(item = {}) {
  const explicit = text(item.organizerName)
  const brotherhood = text(item.brotherhoodName)
  const councilEvent = /\bv[ií]a\s*[- ]?\s*crucis\b[^.]*\bdel consejo\b/iu.test(text(item.title))
  return {
    name: explicit || (councilEvent ? '' : brotherhood),
    href: (!explicit && !councilEvent) || (explicit && explicit.toLocaleLowerCase('es') === brotherhood.toLocaleLowerCase('es'))
      ? item.brotherhoodHref || '' : '',
  }
}

export function agendaEventDateTime(date, time = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(date))) return ''
  return time ? `${date}T${time}:00${madridUtcOffset(date)}` : date
}

export function agendaEventJsonLd(item = {}) {
  const name = text(item.title)
  const days = Array.isArray(item.daySchedules) ? item.daySchedules : []
  const firstDay = days.find((day) => day.celebrationDate === item.date)
  const lastDay = days.find((day) => day.celebrationDate === (item.endDate || item.date))
  const startTime = agendaEventClock(days.length ? firstDay || {} : item)
  const startDate = agendaEventDateTime(item.date, startTime)
  if (!name || !startDate) return null
  const endTime = days.length ? closingClock(lastDay) : (relativeClock.test(text(item.timeText)) ? '' : clock(item.endTime))
  const endDate = item.endDate && item.endDate !== item.date
    ? agendaEventDateTime(item.endDate, endTime)
    : (endTime && startTime && endTime >= startTime ? agendaEventDateTime(item.date, endTime) : '')
  const url = absoluteUrl(item.eventHref || agendaItemSharePath(item))
  const municipality = text(item.municipality)
  const status = schemaEventStatus(item)
  const organizerName = item.schemaOrganizer ? text(item.schemaOrganizer.name) : item.category === 'concerts' ? text(item.relatedBrotherhoodName) : text(item.organizer)
  const organizerPath = item.schemaOrganizer ? item.schemaOrganizer.href : item.category === 'concerts' ? item.relatedBrotherhoodHref : item.organizerHref
  const performers = item.category === 'concerts' ? agendaEventPerformers(item.bands) : []
  const image = item.photo?.source === 'event' && item.photo.path ? absoluteUrl(item.photo.path) : ''
  return {
    '@type': 'Event',
    name,
    url,
    startDate,
    ...(previousEventStartDate(item) ? { previousStartDate: previousEventStartDate(item) } : {}),
    ...(endDate ? { endDate } : {}),
    ...(text(item.summary) ? { description: text(item.summary).slice(0, 300) } : {}),
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(status ? { eventStatus: status } : {}),
    ...(image ? { image: [image] } : {}),
    ...(performers.length ? { performer: performers } : {}),
    ...(organizerName && organizerName !== 'Entidad organizadora'
      ? { organizer: organizationJsonLdRef({ name: organizerName, path: String(organizerPath || '').startsWith('/hermandades/') ? organizerPath : '' }) }
      : {}),
    location: {
      '@type': 'Place',
      name: text(item.place) || municipality || 'Sevilla',
      address: {
        '@type': 'PostalAddress',
        ...(municipality ? { addressLocality: municipality } : {}),
        addressRegion: text(item.region) || 'Sevilla',
        addressCountry: 'ES',
      },
    },
  }
}

// Lista de eventos: un acto una sola vez (los de varios días se repiten por día
// en las listas de periodo) y solo los que no han pasado.
export function agendaEventListJsonLd(items = [], { name = '', url = '', limit = 40 } = {}) {
  const seen = new Set()
  const events = []
  for (const item of items) {
    const key = item.key || `${item.category}:${item.id}`
    if (seen.has(key) || item.isPast) continue
    const event = agendaEventJsonLd(item)
    if (!event) continue
    seen.add(key)
    events.push(event)
    if (events.length >= limit) break
  }
  if (!events.length) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    ...(name ? { name } : {}),
    ...(url ? { url } : {}),
    numberOfItems: events.length,
    itemListElement: events.map((event, index) => ({ '@type': 'ListItem', position: index + 1, item: event })),
  }
}
