import { buildInmaculadaRoute, isKissingDevotionItem } from './inmaculada-route.js'

export const ESPERANZA_ROUTE_PATH = '/agenda-cofrade/besamanos-esperanza'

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
