// HC-PUBLISH-AUTO-01 · Conexiones públicas que faltaban, en funciones puras.
//
// Seleccionan, de lecturas que la web ya tiene en caché, lo que corresponde a
// una ficha. No hacen consultas: el componente que las usa reutiliza la caché
// compartida (igualás: public-crew-events; Agenda: public-agenda).

function isoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : ''
}

const SHORT_DATE = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })

export function shortDateLabel(value) {
  const date = isoDate(value)
  if (!date) return ''
  return SHORT_DATE.format(new Date(`${date}T12:00:00Z`)).replace(/\./g, '')
}

/**
 * Próxima igualá o ensayo de un Paso (vínculo crew_event_steps), de la lectura
 * del calendario de igualás. Excluye suspendidas y canceladas.
 */
export function nextCrewEventForStep(events = [], stepId, today = '') {
  if (!stepId) return null
  const upcoming = (Array.isArray(events) ? events : [])
    .filter((event) => event?.isUpcoming && !event.isCancelled && event.eventStatus !== 'suspended')
    .filter((event) => !today || !event.date || event.date >= today)
    .filter((event) => (event.steps || []).some((step) => step?.id === stepId))
    .sort((a, b) => `${a.date || '9999'}T${a.startTime || '23:59'}`.localeCompare(`${b.date || '9999'}T${b.startTime || '23:59'}`))
  const event = upcoming[0]
  if (!event) return null
  return {
    id: event.id,
    label: event.eventTypeLabel || 'Convocatoria',
    date: event.date,
    dateLabel: shortDateLabel(event.date),
    time: event.startTime || event.timeText || '',
    href: event.detailHref || '/igualas-y-ensayos',
    status: event.eventStatus || 'announced',
    more: upcoming.length - 1,
  }
}

/**
 * Próximo culto dedicado a una Imagen (cults.image_entity_id), de la lectura de
 * cultos que ya usa la Agenda. Un culto en curso (empezó y no ha terminado) cuenta.
 */
export function nextCultForImage(devotions = [], imageId, today = '') {
  if (!imageId) return null
  const candidates = (Array.isArray(devotions) ? devotions : [])
    .filter((item) => item?.imageEntityId === imageId && !item.isCancelled && !item.isPast)
    .filter((item) => isoDate(item.date))
    .filter((item) => !today || (item.endDate || item.date) >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
  const item = candidates[0]
  if (!item) return null
  const ongoing = Boolean(today && item.date <= today && (item.endDate || item.date) >= today)
  return {
    id: item.id,
    label: item.devotionType || item.title || 'Culto',
    title: item.title || item.devotionType || 'Culto',
    date: item.date,
    endDate: item.endDate || '',
    dateLabel: item.endDate && item.endDate !== item.date
      ? `${shortDateLabel(item.date)} – ${shortDateLabel(item.endDate)}`
      : shortDateLabel(item.date),
    time: item.timeText || '',
    href: item.detailHref || '/agenda-cofrade',
    ongoing,
    more: candidates.length - 1,
  }
}
