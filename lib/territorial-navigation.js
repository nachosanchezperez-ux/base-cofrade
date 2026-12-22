// Navegación de la Agenda: qué guías cofrades municipales y qué calendarios por
// tipo enlazar, y con qué peso.
//
// Solo se enlazan guías que existen (la misma regla que la página
// /agenda-cofrade/localidad/[localidad]): la localidad tiene alguna cita próxima,
// alguna convocatoria de igualá o alguna Hermandad con ficha indexable. Las que
// tienen Hermandad son «permanentes» (indexables); las que solo tienen citas se
// enlazan mientras dure la cita, porque su guía es noindex.
//
// Módulo puro (rutas relativas) para probarlo con node --test.
import { agendaMunicipalityRouteSlug } from './agenda-cofrade-location.js'
import { localityLabel, localitySlug } from './brotherhood-directory.js'
import { isAgendaItemOver } from './agenda-clock.js'

export const TERRITORIAL_WINDOW_DAYS = 14

function addDays(key = '', amount = 0) {
  const [year, month, day] = String(key).split('-').map(Number)
  if (!year || !month || !day) return ''
  const date = new Date(Date.UTC(year, month - 1, day + amount))
  return date.toISOString().slice(0, 10)
}

export function territorialGuideHref(slug = '') {
  return slug ? `/agenda-cofrade/localidad/${slug}` : ''
}

function isActive(item, now) {
  return Boolean(item?.isUpcoming) && !item?.isCancelled && !isAgendaItemOver(item, now)
}

/**
 * @returns {{ slug, label, href, upcoming, nextDate, brotherhoods, evergreen }[]}
 *   ordenadas: primero las que tienen citas en los próximos 14 días (más citas
 *   antes), después las permanentes por número de Hermandades.
 */
export function buildTerritorialNavigation({
  agendaItems = [],
  crewEvents = [],
  brotherhoods = [],
  today = '',
  now = new Date(),
  windowDays = TERRITORIAL_WINDOW_DAYS,
} = {}) {
  const until = today ? addDays(today, windowDays) : ''
  const places = new Map()
  const place = (slug, label) => {
    if (!slug) return null
    if (!places.has(slug)) places.set(slug, { slug, label: '', upcoming: 0, nextDate: '', brotherhoods: 0 })
    const entry = places.get(slug)
    if (!entry.label && label) entry.label = slug === 'sevilla-capital' ? 'Sevilla capital' : label
    return entry
  }

  const countEvent = (municipality, date, active) => {
    const entry = place(agendaMunicipalityRouteSlug(municipality), String(municipality || '').trim())
    if (!entry || !active) return
    entry.exists = true
    if (!date || (today && date < today) || (until && date > until)) return
    entry.upcoming += 1
    if (!entry.nextDate || date < entry.nextDate) entry.nextDate = date
  }

  for (const item of agendaItems) countEvent(item?.municipality, item?.date || '', isActive(item, now))
  for (const event of crewEvents) {
    countEvent(event?.municipality, event?.date || '', isActive({
      isUpcoming: event?.isUpcoming,
      isCancelled: event?.isCancelled,
      date: event?.date,
      startTime: event?.startTime,
      timeText: event?.timeText,
    }, now))
  }

  const seenBrotherhoods = new Set()
  for (const brotherhood of brotherhoods) {
    const key = brotherhood?.id || brotherhood?.slug
    if (!brotherhood?.slug || seenBrotherhoods.has(key)) continue
    seenBrotherhoods.add(key)
    const entry = place(localitySlug(brotherhood), localityLabel(brotherhood))
    if (!entry) continue
    entry.exists = true
    entry.brotherhoods += 1
  }

  return [...places.values()]
    .filter((entry) => entry.exists && entry.label && (entry.upcoming > 0 || entry.brotherhoods > 0))
    .map(({ exists, ...entry }) => ({
      ...entry,
      href: territorialGuideHref(entry.slug),
      evergreen: entry.brotherhoods > 0,
    }))
    .sort((first, second) => (
      (second.upcoming > 0) - (first.upcoming > 0)
      || second.upcoming - first.upcoming
      || second.brotherhoods - first.brotherhoods
      || first.label.localeCompare(second.label, 'es', { sensitivity: 'base' })
    ))
}

// Localidades con actividad próxima (las primeras, para destacar).
export function activeLocalities(places = [], limit = 8) {
  return places.filter((entry) => entry.upcoming > 0).slice(0, limit)
}

// Índice completo: las guías permanentes, por orden alfabético y Sevilla primero.
export function evergreenLocalities(places = []) {
  return places
    .filter((entry) => entry.evergreen)
    .sort((first, second) => {
      if (first.slug === 'sevilla-capital') return -1
      if (second.slug === 'sevilla-capital') return 1
      return first.label.localeCompare(second.label, 'es', { sensitivity: 'base' })
    })
}

// Calendarios permanentes por tipo de acto. Son páginas indexables del sitemap que
// la Agenda solo ofrecía como filtro (sin URL) o según la temporada.
export function agendaTypeLinks(cuaresmaYear = '') {
  return [
    { href: '/agenda-cofrade/besamanos', label: 'Besamanos y besapiés' },
    { href: '/agenda-cofrade/rosarios', label: 'Rosarios y traslados' },
    { href: '/agenda-cofrade/via-crucis', label: 'Vía Crucis' },
    { href: '/agenda-cofrade/cuaresma', label: `Cuaresma ${cuaresmaYear}`.trim() },
    { href: '/igualas-y-ensayos', label: 'Igualás y ensayos' },
  ]
}
