import { buildInmaculadaRoute, isKissingDevotionItem } from './inmaculada-route.js'

export const ESPERANZA_ROUTE_PATH = '/agenda-cofrade/besamanos-esperanza'

// Title y description (HC-ESPERANZA-02): el año en el title, Sevilla y la
// provincia y las advocaciones más buscadas en la description (≤ 160).
export function esperanzaSeoCopy(year = '') {
  const label = year ? `Besamanos de la Esperanza ${year}` : 'Besamanos de la Esperanza'
  return {
    title: `${label} en Sevilla`,
    description: `${label} en Sevilla y provincia, del 14 al 21 de diciembre: Macarena, Triana, La O, el Sol… Horarios, templos y tu ruta en Google Maps.`,
  }
}

export function esperanzaWindow(today = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return null
  const current = Number(today.slice(0, 4))
  const year = today > `${current}-12-21` ? current + 1 : current
  return { year, start: `${year}-12-14`, end: `${year}-12-21`, feast: `${year}-12-18`, homeVisible: today >= `${year}-12-08` && today <= `${year}-12-21` }
}

export function esperanzaRouteEventItems(items = [], today = '') {
  const range = esperanzaWindow(today)
  if (!range) return []
  const title = /\besperanza\b|\bmacarena\b|\b(?:virgen|señora|santisima|santísima)\s+de\s+la\s+o\b|\b(?:virgen|señora)\s+del\s+sol\b/i
  return items.filter(item => isKissingDevotionItem(item) && !item.isCancelled && title.test(item.title || '') && item.date && item.date <= range.end && (item.endDate || item.date) >= range.start)
}

export function buildEsperanzaRoute(items = [], today = '') {
  const range = esperanzaWindow(today)
  return range ? buildInmaculadaRoute(esperanzaRouteEventItems(items, today), today, range) : null
}

// Cabecera del especial (HC-ESPERANZA-02): las cifras salen de la ruta ya
// construida, sin lecturas nuevas. Un besamanos de varios días cuenta una vez.
export function esperanzaHeroSummary(route) {
  if (!route?.days?.length) return null
  const stops = route.days.flatMap((day) => day.towns.flatMap((town) => town.stops))
  const eventIds = new Set(stops.map((stop) => String(stop.id).split(':')[0]))
  const temples = new Set(stops.map((stop) => `${stop.place}|${stop.municipality}`.toLocaleLowerCase('es')))
  const municipalities = new Set(stops.map((stop) => stop.municipality || 'Sevilla'))
  return {
    year: route.window.year,
    besamanos: eventIds.size,
    temples: temples.size,
    municipalities: municipalities.size,
    feastCount: route.feastCount || 0,
  }
}
