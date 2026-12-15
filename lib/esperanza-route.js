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

// Otros besamanos de esos mismos días (Guadalupe, el Amparo, Loreto…): no son
// de la Esperanza, pero caben en la misma ruta. Van aparte en cada jornada y
// no cuentan en las cifras del especial (HC-ESPERANZA-03, 15/12/2026).
export function esperanzaCompanionItems(items = [], today = '') {
  const range = esperanzaWindow(today)
  if (!range) return []
  const own = new Set(esperanzaRouteEventItems(items, today).map((item) => item.id))
  return (Array.isArray(items) ? items : []).filter((item) => isKissingDevotionItem(item) && !item.isCancelled && !own.has(item.id) && item.date && item.date <= range.end && (item.endDate || item.date) >= range.start)
}

export function buildEsperanzaRoute(items = [], today = '') {
  const range = esperanzaWindow(today)
  if (!range) return null
  const route = buildInmaculadaRoute(esperanzaRouteEventItems(items, today), today, range)
  const companions = buildInmaculadaRoute(esperanzaCompanionItems(items, today), today, range)
  const byDay = new Map(companions.days.map((day) => [day.date, day]))
  // Solo en las jornadas que ya tienen Esperanzas: el especial no abre días nuevos.
  route.days = route.days.map((day) => ({ ...day, others: byDay.get(day.date)?.towns || [], othersCount: byDay.get(day.date)?.count || 0 }))
  route.othersTotal = route.days.reduce((sum, day) => sum + day.othersCount, 0)
  return route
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
