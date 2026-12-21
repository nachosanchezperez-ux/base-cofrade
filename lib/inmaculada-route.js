// Ruta de besamanos de la Inmaculada (29/11/2026). Página anual y permanente
// (/agenda-cofrade/besamanos-inmaculada) que reúne los besamanos y besapiés de
// los días del puente: del 4 al 13 de diciembre, con el 8 en el centro.
// Política pura: no consulta la base; recibe los actos de la Agenda.
import { agendaTemporalDateInfo, withAgendaTemporalDay } from './agenda-temporal-display.js'
import { agendaItemSharePath } from './share.js'
import { agendaPhotoEditTarget } from './agenda-event-photo.js'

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

// A pie si todas las paradas que abre Google Maps están en la misma localidad;
// en coche si la ruta junta varias (Sevilla y pueblos de la provincia).
export function routeTravelMode(stops = []) {
  const towns = new Set(stops.filter((stop) => mapsPlaceQuery(stop)).slice(0, MAPS_ROUTE_MAX_STOPS)
    .map((stop) => (stop.municipality || 'Sevilla').toLocaleLowerCase('es')))
  return towns.size > 1 ? 'driving' : 'walking'
}

// Ruta desde la ubicación del usuario por las paradas elegidas, en orden.
export function mapsRouteUrl(stops = []) {
  const queries = stops.map(mapsPlaceQuery).filter(Boolean).slice(0, MAPS_ROUTE_MAX_STOPS)
  if (!queries.length) return ''
  const destination = queries[queries.length - 1]
  const waypoints = queries.slice(0, -1)
  const params = new URLSearchParams({ api: '1', destination, travelmode: routeTravelMode(stops) })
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

export function buildInmaculadaRoute(items = [], today = '', customRange = null) {
  const range = customRange || inmaculadaWindow(today)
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
        // Lápiz de la foto de la imagen (HC-AGENDA-LAPIZ-01), solo con sesión del Panel.
        photoEdit: agendaPhotoEditTarget(item),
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

// Destacado de la Inmaculada en la portada (02/12/2026): todo lo de la
// Inmaculada en Sevilla y su provincia del 4 al 13 de diciembre (procesiones,
// rosarios, cultos y la ruta de besamanos), visible del 25 de noviembre al 13.
const INMACULADA_TEXT = /inmaculad|pur[ií]sima|concepci[oó]n|pura y limpia/i

function inmaculadaTime(item = {}) {
  const start = String(item.startTime || '').slice(0, 5)
  if (/^\d{2}:\d{2}$/.test(start)) return start
  return String(item.timeText || '').trim() || 'Hora por confirmar'
}

function inmaculadaEntry(item, day) {
  const info = agendaTemporalDateInfo(day)
  return {
    id: `${item.category}:${item.id}:${day}`,
    date: day,
    day: Number(day.slice(8, 10)),
    weekday: String(info.weekdayLabel || '').split(',')[0],
    time: inmaculadaTime(item),
    title: routeProcessionTitle(item.title),
    organizer: item.organizer || '',
    municipality: item.municipality || '',
    kind: item.categoryLabel || '',
    href: item.eventHref || agendaItemSharePath(item),
  }
}

export function homeInmaculadaHighlight(items = [], today = '') {
  const range = inmaculadaWindow(today)
  if (!range?.homeVisible) return null
  const route = buildInmaculadaRoute(items, today)
  // Solo salidas (procesiones y rosarios) y besamanos: sin misas ni otros cultos.
  const outings = []
  const kissing = []
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.isCancelled) continue
    const start = dateKey(item.date)
    if (!start) continue
    const end = dateKey(item.endDate) || start
    if (start > range.end || end < range.start || end < today) continue
    const day = [start, range.start, today].sort().at(-1)
    const related = INMACULADA_TEXT.test(`${item.title || ''} ${item.organizer || ''}`)
    if (item.category === 'processions' || item.category === 'rosaries') {
      if (related || day === range.feast) outings.push(inmaculadaEntry(item, day))
    } else if (isKissingDevotionItem(item) && related) {
      const shown = today <= range.feast && start <= range.feast && end >= range.feast ? range.feast : day
      kissing.push(inmaculadaEntry(item, shown))
    }
  }
  const byTime = (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
  outings.sort(byTime)
  kissing.sort(byTime)
  // Después de la fiesta no prolongar el destacado con otros besamanos de diciembre.
  const kissingTotal = today > range.feast ? kissing.length : route?.total || 0
  if (!kissingTotal && !outings.length) return null
  const daysToFeast = Math.round((Date.parse(`${range.feast}T12:00:00Z`) - Date.parse(`${dateKey(today)}T12:00:00Z`)) / 86400000)
  return {
    year: range.year,
    isFeastToday: today === range.feast,
    daysToFeast,
    counts: {
      processions: outings.filter((entry) => !/rosario/i.test(entry.kind)).length,
      rosaries: outings.filter((entry) => /rosario/i.test(entry.kind)).length,
      kissing: kissingTotal,
    },
    outings: outings.slice(0, 6),
    kissing: kissing.slice(0, 4),
    routeHref: INMACULADA_ROUTE_PATH,
  }
}
