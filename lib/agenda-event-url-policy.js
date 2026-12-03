import { preservedAgendaEventPaths } from './agenda-preserved-event-paths.js'
import { agendaEventAnchor } from './agenda-event-presentation.js'

const eventPage = /^\/(?:agenda-cofrade\/rosarios|extraordinarias|procesiones-de-gloria)\/[^/]+\/?$/

export function isPreservedAgendaEventPath(value) {
  const path = new URL(value, 'https://hilocofrade.es').pathname.replace(/\/$/, '')
  return preservedAgendaEventPaths.has(path)
}

export function agendaEventDetailHref(item, family) {
  const path = item.slug ? `/${family}/${item.slug}` : ''
  if (path && isPreservedAgendaEventPath(path)) return path
  const type = String(item.outingType || item.mode || '').toLocaleLowerCase('es')
  const category = family === 'agenda-cofrade/rosarios' || type.includes('rosario') ? 'rosaries' : type.includes('traslado') ? 'transfers' : 'processions'
  return `/agenda-cofrade#${agendaEventAnchor({ key: `${category}:${item.id}` })}`
}

// Enlace de una tarjeta del directorio de Extraordinarias (calendario de
// Andalucía, 03/12/2026). Las fichas conservadas mantienen su página; el resto
// se comparte con el ancla de su propia tarjeta en /extraordinarias, que sigue
// disponible en el archivo cuando la salida ya se ha celebrado (la Agenda solo
// muestra lo próximo y solo Sevilla). Las URL /extraordinarias/<slug> no
// conservadas redirigen con 308 a esa misma tarjeta (app/extraordinarias/[slug]).
export function extraordinaryCardAnchor(item = {}) {
  return String(item.anchor || item.slug || item.id || '')
}

export function extraordinaryDetailHref(item = {}) {
  const path = item.slug ? `/extraordinarias/${item.slug}` : ''
  if (path && isPreservedAgendaEventPath(path)) return path
  return `/extraordinarias#${extraordinaryCardAnchor(item)}`
}

// Solo las fichas que se sirven como página propia van al ItemList.
export function isStandaloneExtraordinaryPath(href = '') {
  return /^\/extraordinarias\/[^/#?]+$/.test(String(href))
}

export function allowAgendaSitemapUrl(value) {
  const url = new URL(value, 'https://hilocofrade.es')
  if (url.pathname === '/agenda-cofrade' && url.hash) return false
  return !eventPage.test(url.pathname) || isPreservedAgendaEventPath(url.pathname)
}
