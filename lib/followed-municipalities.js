// «Mis localidades» (Mi Hilo, HC-RECURRENCIA-365-01): igual que «Mis hermandades»
// y «Mis bandas», la selección vive solo en el navegador (localStorage), sin
// cuentas ni datos personales en el servidor. Reutiliza la normalización de
// lib/followed-brotherhoods.js con su propia clave y su propio evento.
// El identificador es el slug canónico de la guía municipal
// (/agenda-cofrade/localidad/<slug>; Sevilla es «sevilla-capital»).
import { normalizeFollowed, toggleFollowed } from './followed-brotherhoods.js'
import { agendaMunicipalityRouteSlug } from './agenda-cofrade-location.js'

export const FOLLOWED_MUNICIPALITIES_STORAGE_KEY = 'hc:mis-localidades:v1'
export const FOLLOWED_MUNICIPALITIES_CHANGE_EVENT = 'hc:mis-localidades'

export function normalizeFollowedMunicipalities(value) {
  const list = Array.isArray(value) ? value : []
  return normalizeFollowed(list.map((item) => ({ ...item, slug: agendaMunicipalityRouteSlug(item?.slug) || item?.slug })))
}

export function toggleFollowedMunicipality(list, municipality) {
  const slug = agendaMunicipalityRouteSlug(municipality?.slug) || String(municipality?.slug || '')
  return toggleFollowed(normalizeFollowedMunicipalities(list), { slug, name: municipality?.name, municipality: '' })
}

let memoryRaw = '[]'

export function writeFollowedMunicipalities(list) {
  const value = normalizeFollowedMunicipalities(list)
  memoryRaw = JSON.stringify(value)
  try {
    window.localStorage.setItem(FOLLOWED_MUNICIPALITIES_STORAGE_KEY, memoryRaw)
  } catch {
    // Sin almacenamiento (modo privado o bloqueado): se mantiene en esta visita.
  }
  try {
    window.dispatchEvent(new CustomEvent(FOLLOWED_MUNICIPALITIES_CHANGE_EVENT, { detail: value }))
  } catch {
    // Sin sincronización entre componentes en navegadores muy antiguos.
  }
  return value
}

export function subscribeFollowedMunicipalities(callback) {
  if (typeof window === 'undefined') return () => {}
  const onStorage = (event) => { if (event.key === FOLLOWED_MUNICIPALITIES_STORAGE_KEY) callback() }
  window.addEventListener(FOLLOWED_MUNICIPALITIES_CHANGE_EVENT, callback)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(FOLLOWED_MUNICIPALITIES_CHANGE_EVENT, callback)
    window.removeEventListener('storage', onStorage)
  }
}

let cachedRaw = null
let cachedList = []
export function followedMunicipalitiesSnapshot() {
  let raw = memoryRaw
  try { raw = window.localStorage.getItem(FOLLOWED_MUNICIPALITIES_STORAGE_KEY) ?? memoryRaw } catch { raw = memoryRaw }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    try { cachedList = normalizeFollowedMunicipalities(JSON.parse(raw)) } catch { cachedList = [] }
  }
  return cachedList
}

const EMPTY = []
export function followedMunicipalitiesServerSnapshot() {
  return EMPTY
}
