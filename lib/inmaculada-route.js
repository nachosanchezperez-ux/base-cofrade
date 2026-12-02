// Ruta de besamanos de la Inmaculada (29/11/2026). Página anual y permanente
// (/agenda-cofrade/besamanos-inmaculada) que reúne los besamanos y besapiés de
// los días del puente: del 4 al 13 de diciembre, con el 8 en el centro.
// Política pura: no consulta la base; recibe los actos de la Agenda.
import { agendaTemporalDateInfo, withAgendaTemporalDay } from './agenda-temporal-display.js'

export const INMACULADA_ROUTE_PATH = '/agenda-cofrade/besamanos-inmaculada'
// Paradas que Google Maps admite en una ruta abierta por enlace (destino + 9).
export const MAPS_ROUTE_MAX_STOPS = 10

const KISSING = /besaman|besapi/i

function dateKey(value = '') {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').slice(0, 10)) ? String(value).slice(0, 10) : ''
}

function addDays(key, days) {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// Ventana del año en curso; pasado el 13 de diciembre, la del año siguiente.
export function inmaculadaWindow(today = '') {
  const key = dateKey(today)
  if (!key) return null
  const year = Number(key.slice(0, 4))
  const seasonYear = key > `${year}-12-13` ? year + 1 : year
  return {
    year: seasonYear,
    start: `${seasonYear}-12-04`,
    end: `${seasonYear}-12-13`,
    feast: `${seasonYear}-12-08`,
    // El acceso de la portada se ve desde el 25 de noviembre hasta el 13.
    homeVisible: key >= `${seasonYear}-11-25` && key <= `${seasonYear}-12-13`,
  }
}

export function isKissingDevotionItem(item) {
  return item?.category === 'devotions' && KISSING.test(String(item.categoryLabel || item.title || ''))
}

export function mapsPlaceQuery(stop) {
  return [stop.place, stop.municipality].filter(Boolean).join(', ')
}

export function mapsSearchUrl(stop) {
  const query = mapsPlaceQuery(stop)
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : ''
}

// Ruta a pie desde la ubicación del usuario por las paradas elegidas, en orden.
export function mapsRouteUrl(stops = []) {
  const queries = stops.map(mapsPlaceQuery).filter(Boolean).slice(0, MAPS_ROUTE_MAX_STOPS)
  if (!queries.length) return ''
  const destination = queries[queries.length - 1]
  const waypoints = queries.slice(0, -1)
  const params = new URLSearchParams({ api: '1', destination, travelmode: 'walking' })
  if (waypoints.length) params.set('waypoints', waypoints.join('|'))
  return `https://www.google.com/maps/dir/?${params.toString()}`
}

function timeSortKey(stop) {
  const match = String(stop.timeText || '').match(/(\d{1,2}):(\d{2})/)
  return match ? match[1].padStart(2, '0') + match[2] : '99'
}

// Días de la ruta con sus paradas, agrupadas por localidad (Sevilla primero).
// Toda la página es de besamanos: la tarjeta muestra la imagen («Nuestra
// Señora de Guía»), no «Besamanos a Nuestra Señora de Guía». Si lo que queda
// no es una imagen (p. ej. «Besamanos extraordinario del 425 aniversario»),
// se conserva el título original.
const KISSING_PREFIX = /^(?:devoto|solemne)?\s*besamanos(?:\s+(?:extraordinario|magno))?(?:\s+de\s+[^·]+·)?\s*(?:a\s+|al\s+|de\s+|del\s+)?/i
export function kissingStopTitle(title = '') {
  const text = String(title || '').trim()
  const rest = text.replace(KISSING_PREFIX, '').trim()
  if (!rest || rest === text || /^\d|aniversario/i.test(rest)) return text
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

// El año ya está en la página: «Procesión de la Inmaculada · Lebrija · 2026»
// se muestra sin «· 2026».
export function routeProcessionTitle(title = '') {
  return String(title || '').replace(/\s*·?\s*\b(19|20)\d{2}\s*$/, '').trim() || String(title || '')
}

export function buildInmaculadaRoute(items = [], today = '') {
  const range = inmaculadaWindow(today)
  if (!range) return null
  const byDay = new Map()
  // Procesiones de esos días (p. ej. la Pura y Limpia del Postigo): se
  // destacan arriba de su jornada.
  const processionsByDay = new Map()
  for (const item of Array.isArray(items) ? items : []) {
    const day = dateKey(item?.date)
    if (item?.category !== 'processions' || item.isCancelled || !day || day < range.start || day > range.end) continue
    processionsByDay.set(day, [...(processionsByDay.get(day) || []), {
      id: item.id,
      title: routeProcessionTitle(item.title),
      kind: item.categoryLabel || 'Procesión',
      brotherhood: item.organizer || '',
      href: item.href || item.organizerHref || '',
      place: item.place || '',
      municipality: item.municipality || '',
      timeText: [item.startTime, item.endTime].filter(Boolean).join(' – ') || item.timeText || '',
      imagePath: item.imageKind === 'photo' ? item.imagePath : '',
      crestPath: item.crestPath || '',
    }])
  }
  for (const item of Array.isArray(items) ? items : []) {
    if (!isKissingDevotionItem(item) || item.isCancelled) continue
    const start = dateKey(item.date)
    if (!start) continue
    const end = dateKey(item.endDate) || start
    for (let day = start; day <= end; day = addDays(day, 1)) {
      if (day < range.start || day > range.end) continue
      const dayItem = withAgendaTemporalDay(item, day)
      const stop = {
        id: `${item.id}:${day}`,
        title: item.title,
        displayTitle: kissingStopTitle(item.title),
        kind: item.categoryLabel || 'Besamanos',
        isMagno: /^besamanos\s+magno/i.test(String(item.title || '')),
        brotherhood: item.organizer || '',
        brotherhoodHref: item.organizerHref || '',
        place: item.place || '',
        municipality: item.municipality || '',
        timeText: dayItem.timeText || '',
        crestPath: item.crestPath || '',
        imagePath: item.imageKind === 'photo' ? item.imagePath : '',
        imageAlt: item.imageAlt || '',
        isExtraordinary: /extraordinari/i.test(String(item.categoryLabel || '')),
      }
      stop.mapsUrl = mapsSearchUrl(stop)
      const list = byDay.get(day) || []
      // Un mismo acto no se repite en el día (p. ej. dos fuentes del mismo culto).
      if (!list.some((other) => other.title === stop.title && other.brotherhood === stop.brotherhood)) list.push(stop)
      byDay.set(day, list)
    }
  }

  for (const day of processionsByDay.keys()) if (!byDay.has(day)) byDay.set(day, [])
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, stops]) => {
    const groups = new Map()
    for (const stop of stops) {
      const key = stop.municipality || 'Sevilla'
      groups.set(key, [...(groups.get(key) || []), stop])
    }
    const towns = [...groups.entries()]
      .sort(([a], [b]) => (a === 'Sevilla' ? -1 : b === 'Sevilla' ? 1 : a.localeCompare(b, 'es')))
      .map(([municipality, list]) => ({
        municipality,
        stops: list.sort((a, b) => timeSortKey(a).localeCompare(timeSortKey(b)) || a.brotherhood.localeCompare(b.brotherhood, 'es')),
      }))
    return { date, info: agendaTemporalDateInfo(date), isFeast: date === range.feast, count: stops.length, towns, processions: processionsByDay.get(date) || [] }
  })

  return {
    window: range,
    days,
    total: days.reduce((sum, day) => sum + day.count, 0),
    feastCount: days.find((day) => day.isFeast)?.count || 0,
  }
}

// Acceso de la portada: solo del 25 de noviembre al 13 de diciembre y si hay
// besamanos anunciados.
export function homeInmaculadaRoute(items = [], today = '') {
  const range = inmaculadaWindow(today)
  if (!range?.homeVisible) return null
  const route = buildInmaculadaRoute(items, today)
  if (!route?.total) return null
  return { year: range.year, total: route.total, feastCount: route.feastCount, isFeastToday: today === range.feast, href: INMACULADA_ROUTE_PATH }
}

// Datos estructurados de la ruta (SEO, 02/12/2026): los actos del 4 al 13 de
// diciembre (besamanos, besapiés y procesiones) como lista de Event, igual que
// las demás listas de la Agenda.
export function inmaculadaRouteEventItems(items = [], today = '') {
  const range = inmaculadaWindow(today)
  if (!range) return []
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (item?.isCancelled) return false
    if (item?.category !== 'processions' && !isKissingDevotionItem(item)) return false
    const start = dateKey(item.date)
    const end = dateKey(item.endDate) || start
    return Boolean(start) && start <= range.end && end >= range.start
  })
}
