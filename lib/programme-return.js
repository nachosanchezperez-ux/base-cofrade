// «Volver al programa» (27/12/2026): al pasar del Programa de Mano a la ficha
// de una Hermandad se guarda, solo en esta pestaña, a qué cofradía volver.
// Sin parámetros en la URL de la ficha (no hay versiones duplicadas para
// Google) y sin registro: si no se llegó desde el programa, no se ve nada.
import { PROGRAMME_PATH, dayPath } from './holy-week-programme.js'

export const PROGRAMME_RETURN_KEY = 'hc:programa-2027:volver'
// Pasado este tiempo, la vuelta ya no se ofrece (otra visita, otro interés).
export const PROGRAMME_RETURN_TTL = 3 * 60 * 60 * 1000

// Ruta base de la ficha a la que se va: /hermandades/<slug> (sin ancla ni subrutas).
export function brotherhoodBase(href = '') {
  const match = String(href || '').match(/^\/hermandades\/([^/?#]+)/)
  return match ? `/hermandades/${match[1]}` : ''
}

// Qué guardar al pulsar un enlace a la ficha desde una cofradía del programa.
// itemId es el id de la tarjeta («jueves-santo--el-valle»), que reabre la
// cofradía al volver; search conserva el pueblo elegido (?municipio=).
export function programmeReturnEntry({ href = '', itemId = '', days = [], activeDayId = '', search = '', now = Date.now() } = {}) {
  const brotherhood = brotherhoodBase(href)
  const [dayId] = String(itemId || '').split('--')
  const day = (Array.isArray(days) ? days : []).find((candidate) => candidate.id === dayId)
  if (!brotherhood || !day) return null
  const query = dayId === activeDayId && /^\?municipio=[a-z0-9-]+$/.test(search) ? search : ''
  return { brotherhood, href: `${dayPath(day.id)}${query}#${itemId}`, dayName: day.name, at: now }
}

// Lo guardado solo vale en la ficha de esa Hermandad (y sus capítulos) y
// durante unas horas; cualquier dato raro se descarta.
export function readProgrammeReturn(raw, pathname = '', now = Date.now()) {
  let entry = raw
  if (typeof raw === 'string') {
    try { entry = JSON.parse(raw) } catch { return null }
  }
  if (!entry || typeof entry !== 'object') return null
  const { brotherhood, href, dayName, at } = entry
  if (typeof href !== 'string' || !href.startsWith(`${PROGRAMME_PATH}/`)) return null
  if (typeof brotherhood !== 'string' || !brotherhood || brotherhoodBase(pathname) !== brotherhood) return null
  if (!Number.isFinite(at) || now - at > PROGRAMME_RETURN_TTL || at > now + 60_000) return null
  return { href, dayName: typeof dayName === 'string' ? dayName : '' }
}
