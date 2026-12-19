import { agendaMunicipalitySlug } from './agenda-cofrade-location.js'

// Estado inicial de la Agenda a partir de la URL (?categoria, ?periodo, ?territorio,
// ?municipio). Lo usa la página en el servidor y el envoltorio de cliente.
export const AGENDA_CATEGORIES = new Set(['all', 'processions', 'transfers', 'rosaries', 'romeries', 'devotions', 'concerts'])
export const AGENDA_PERIODS = new Set(['today', 'tomorrow', 'weekend', 'upcoming'])
export const AGENDA_TERRITORIES = new Set(['all', 'capital', 'province'])
// Un día concreto de la tira de la semana (HC-AGENDA-DIA-01): ?periodo=2026-12-19.
export const AGENDA_DAY_PERIOD = /^\d{4}-\d{2}-\d{2}$/

export function isAgendaDayPeriod(value = '') {
  const text = String(value || '')
  if (!AGENDA_DAY_PERIOD.test(text)) return false
  const date = new Date(`${text}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

function allowedPeriod(getParam) {
  const raw = getParam('periodo')
  const value = (Array.isArray(raw) ? raw[0] : raw) || ''
  if (isAgendaDayPeriod(value)) return value
  // Sin periodo, la Agenda abre en el tablero de hoy (HC-AGENDA-DIA-02).
  // «Próximos» (la lista por meses) es ?periodo=upcoming.
  return AGENDA_PERIODS.has(value) ? value : 'today'
}

function allowedValue(getParam, name, allowed, fallback) {
  const raw = getParam(name)
  const value = (Array.isArray(raw) ? raw[0] : raw) || fallback
  return allowed.has(value) ? value : fallback
}

// getParam(name) devuelve el valor del parámetro: searchParams.get en el cliente o
// la lectura del objeto searchParams de la página en el servidor.
export function agendaInitialStateFromParams(getParam) {
  const initialCategory = allowedValue(getParam, 'categoria', AGENDA_CATEGORIES, 'all')
  const initialPeriod = allowedPeriod(getParam)
  const rawMunicipality = getParam('municipio')
  const requestedMunicipality = agendaMunicipalitySlug((Array.isArray(rawMunicipality) ? rawMunicipality[0] : rawMunicipality) || '')
  const initialTerritory = requestedMunicipality
    ? 'province'
    : allowedValue(getParam, 'territorio', AGENDA_TERRITORIES, 'all')
  const initialMunicipality = initialTerritory === 'province' ? requestedMunicipality : ''

  return {
    initialCategory,
    initialPeriod,
    initialTerritory,
    initialMunicipality,
    stateKey: `${initialCategory}:${initialPeriod}:${initialTerritory}:${initialMunicipality}`,
  }
}
