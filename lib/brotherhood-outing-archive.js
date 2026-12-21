import { isExtraordinaryEvent } from './brotherhood-extraordinary-events.js'

const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const days = { '-9': 'Viernes de Dolores', '-8': 'Sábado de Pasión', '-7': 'Domingo de Ramos', '-6': 'Lunes Santo', '-5': 'Martes Santo', '-4': 'Miércoles Santo', '-3': 'Jueves Santo', '-2': 'Viernes Santo', '-1': 'Sábado Santo', '0': 'Domingo de Resurrección' }
const labels = ['Madrugá', ...Object.values(days)]
export function outingArchiveYear(outing) {
  return String(outing?.fecha || '').match(/^\d{4}/)?.[0] || String(outing?.momento || '').match(/\b(?:19|20)\d{2}\b/)?.[0] || String(outing?.ediciones?.[0]?.ano || '')
}
function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19*a+b-d-g+15)%30, i = Math.floor(c/4), k=c%4
  const l=(32+2*e+2*i-h-k)%7, m=Math.floor((a+11*h+22*l)/451)
  const n=h+l-7*m+114
  return Date.UTC(year,Math.floor(n/31)-1,n%31+1)
}
export function penitenceArchiveDay(outing) {
  const explicit = norm([outing?.diaLiturgico, outing?.nombre, outing?.momento].filter(Boolean).join(' '))
  if (/\bmadrug(?:a|ada)\b/.test(explicit)) return 'Madrugá'
  const day = labels.find(label => explicit.includes(norm(label)))
  if (day) return day
  const date = String(outing?.fecha || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ''
  const year = Number(date.slice(0,4))
  const offset = Math.round((Date.parse(date+'T00:00:00Z')-easter(year))/86400000)
  // Viernes Santo without explicit distinction is ambiguous: do not group.
  return offset === -2 ? '' : (days[offset] || '')
}

// Presentation only. Preserve the individual records and all archival information.
export function groupBrotherhoodOutingArchive(outings = []) {
  const groups = []
  const input = Array.isArray(outings) ? outings : []
  const seen = new Set(), ambiguous = new Set()
  for (const outing of input) {
    if (isExtraordinaryEvent(outing) || !norm(outing.tipo).includes('estacion de penitencia')) continue
    const day = penitenceArchiveDay(outing), year = outingArchiveYear(outing)
    if (!day || !year) continue
    const key = day+':'+year
    if (seen.has(key)) ambiguous.add(day)
    seen.add(key)
  }
  for (const outing of input) {
    if (isExtraordinaryEvent(outing)) continue
    const penitence = norm(outing.tipo).includes('estacion de penitencia')
    const day = penitence ? penitenceArchiveDay(outing) : ''
    const year = outingArchiveYear(outing)
    // A shared liturgical day groups editions even if stored in separate series. Grouping is restricted
    // to different years, so a second outing on the same day is not hidden.
    const key = penitence && day && year && !ambiguous.has(day) ? 'penitence:'+day : penitence && outing.serieId ? 'series:'+outing.serieId : ''
    let group = key && groups.find(g => g.key===key && !g.entries.some(x => outingArchiveYear(x)===year))
    if (!group) { group = { key: key || outing.id, day, penitence, entries: [] }; groups.push(group) }
    group.entries.push(outing)
  }
  for (const group of groups) group.entries.sort((a,b) => String(b.fecha || outingArchiveYear(b)).localeCompare(String(a.fecha || outingArchiveYear(a))))
  return groups
}
