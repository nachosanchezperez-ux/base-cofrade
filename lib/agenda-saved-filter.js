// Filtros persistentes de la Agenda (HC-MOBILE-AGENDA-01): el último lugar y
// tipo elegidos se recuerdan en el navegador (sin cuenta ni cookies) y se
// ofrecen con un toque al volver, sin aplicarse solos: la Agenda abre siempre
// igual para todos (y para Google) y no salta al cargar. Módulo puro.
import { AGENDA_CATEGORIES, AGENDA_TERRITORIES } from './agenda-cofrade-url-state.js'

export const AGENDA_SAVED_FILTER_KEY = 'hc:agenda:ultimo-filtro'

// Solo valores conocidos; null si no hay nada que recordar.
export function sanitizeSavedAgendaFilter(value) {
  if (!value || typeof value !== 'object') return null
  const category = AGENDA_CATEGORIES.has(value.category) ? value.category : 'all'
  const territory = AGENDA_TERRITORIES.has(value.territory) ? value.territory : 'all'
  const municipality = territory === 'province' && /^[a-z0-9-]{1,80}$/.test(String(value.municipality || '')) ? String(value.municipality) : ''
  if (category === 'all' && territory === 'all') return null
  return { category, territory, municipality }
}

export function readSavedAgendaFilter(storage) {
  try {
    return sanitizeSavedAgendaFilter(JSON.parse(storage?.getItem(AGENDA_SAVED_FILTER_KEY) || 'null'))
  } catch {
    return null
  }
}

export function writeSavedAgendaFilter(storage, value) {
  const clean = sanitizeSavedAgendaFilter(value)
  if (!clean) return null
  try { storage?.setItem(AGENDA_SAVED_FILTER_KEY, JSON.stringify(clean)) } catch {}
  return clean
}

export function sameAgendaFilter(first, second) {
  return Boolean(first && second)
    && first.category === second.category
    && first.territory === second.territory
    && first.municipality === second.municipality
}

// «Utrera · Besamanos», «Sevilla capital», «Conciertos».
export function savedAgendaFilterLabel(saved, { categoryLabel = () => '', municipalityLabel = () => '' } = {}) {
  if (!saved) return ''
  const place = saved.territory === 'capital'
    ? 'Sevilla capital'
    : saved.territory === 'province'
      ? (municipalityLabel(saved.municipality) || 'Municipios')
      : ''
  const type = saved.category !== 'all' ? categoryLabel(saved.category) : ''
  return [place, type].filter(Boolean).join(' · ')
}

// Cabecera de cada día: «Hoy» y «Mañana» delante de la fecha.
export function agendaRelativeDayLabel(date = '', today = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today))) return ''
  if (date === today) return 'Hoy'
  const next = new Date(`${today}T12:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return date === next.toISOString().slice(0, 10) ? 'Mañana' : ''
}
