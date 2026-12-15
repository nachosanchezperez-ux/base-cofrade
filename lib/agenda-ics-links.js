import { SITE_URL } from './seo.js'

// Enlaces de suscripción a un calendario .ics publicado en Hilo Cofrade.
// `path` es la ruta del calendario (/calendario/hermandad/<slug>.ics).
export function calendarSubscribeLinks(path = '') {
  const value = String(path || '').trim()
  if (!/^\/calendario\/(?:(?:hermandad|localidad)\/[a-z0-9-]+|mis-hermandades\/[a-z0-9-]+(?:~[a-z0-9-]+)*|mi-hilo\/[hbl]\.[a-z0-9-]+(?:~[a-z0-9-]+)*(?:_[hbl]\.[a-z0-9-]+(?:~[a-z0-9-]+)*){0,2})\.ics$/.test(value)) return null
  const https = new URL(value, SITE_URL).toString()
  const webcal = https.replace(/^https:/, 'webcal:')
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  }
}

export function brotherhoodCalendarPath(slug = '') {
  const value = String(slug || '').trim()
  return /^[a-z0-9-]+$/.test(value) ? `/calendario/hermandad/${value}.ics` : ''
}

// «Mis hermandades» (#agenda-mi-agenda): un único calendario con todas las que
// sigues. La lista va en la ruta (no en la query), que algunos calendarios
// descartan; ordenada para que la misma selección dé la misma URL.
export const FOLLOWED_CALENDAR_MAX = 40

export function followedCalendarPath(slugs = []) {
  const clean = [...new Set((Array.isArray(slugs) ? slugs : []).map((slug) => String(slug || '').trim()).filter((slug) => /^[a-z0-9-]+$/.test(slug)))]
    .sort()
    .slice(0, FOLLOWED_CALENDAR_MAX)
  return clean.length ? `/calendario/mis-hermandades/${clean.join('~')}.ics` : ''
}

export function followedCalendarSlugs(segment = '') {
  return [...new Set(String(segment || '').replace(/\.ics$/i, '').split('~').filter((slug) => /^[a-z0-9-]+$/.test(slug)))].slice(0, FOLLOWED_CALENDAR_MAX)
}

export function localityCalendarPath(slug = '') {
  const value = String(slug || '').trim()
  return /^[a-z0-9-]+$/.test(value) ? `/calendario/localidad/${value}.ics` : ''
}

// Calendario de Mi Hilo: hermandades, bandas y localidades seguidas en una sola
// suscripción. La selección va en la ruta, por grupos ordenados:
//   /calendario/mi-hilo/h.<a>~<b>_b.<c>_l.<d>.ics
// Si solo se siguen hermandades se conserva la ruta «Mis hermandades», para que
// las suscripciones que ya existen no cambien de dirección.
const MI_HILO_GROUPS = Object.freeze([['h', 'brotherhoods'], ['b', 'bands'], ['l', 'municipalities']])
const SLUG_RE = /^[a-z0-9-]+$/

function cleanSlugs(list = []) {
  return [...new Set((Array.isArray(list) ? list : [])
    .map((entry) => String((entry && typeof entry === 'object' ? entry.slug : entry) || '').trim())
    .filter((slug) => SLUG_RE.test(slug)))].sort()
}

export function miHiloCalendarPath(follows = {}) {
  const groups = MI_HILO_GROUPS.map(([prefix, key]) => [prefix, cleanSlugs(follows[key])])
  const [brotherhoods, bands, municipalities] = groups.map(([, slugs]) => slugs)
  if (!bands.length && !municipalities.length) return followedCalendarPath(brotherhoods)
  let room = FOLLOWED_CALENDAR_MAX
  const parts = []
  for (const [prefix, slugs] of groups) {
    const kept = slugs.slice(0, room)
    room -= kept.length
    if (kept.length) parts.push(`${prefix}.${kept.join('~')}`)
  }
  return parts.length ? `/calendario/mi-hilo/${parts.join('_')}.ics` : ''
}

export function miHiloCalendarFollows(segment = '') {
  const follows = { brotherhoods: [], bands: [], municipalities: [] }
  let room = FOLLOWED_CALENDAR_MAX
  for (const part of String(segment || '').replace(/\.ics$/i, '').split('_')) {
    const match = /^([hbl])\.(.+)$/.exec(part)
    if (!match) continue
    const key = MI_HILO_GROUPS.find(([prefix]) => prefix === match[1])[1]
    const slugs = [...new Set(match[2].split('~').filter((slug) => SLUG_RE.test(slug)))]
      .filter((slug) => !follows[key].includes(slug))
      .slice(0, room)
    room -= slugs.length
    follows[key].push(...slugs)
  }
  return follows
}
