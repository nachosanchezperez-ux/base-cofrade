const VIA_CRUCIS = /\bvia[\s-]*crucis\b/
const EVENT_STATUSES = new Set(['announced', 'rescheduled'])

function normalize(value = '') {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
}

function councilFingerprint(item, title, municipality, venue) {
  // A dated Council service can be represented as an outing and a cult.
  // Never identify a generic cult with it merely because it shares a ficha.
  if (!municipality || !venue || !item.brotherhoodHref || (item.datePrecision && item.datePrecision !== 'day')) return ''
  if (/\b(?:traslado|regreso|retorno)\b/.test(title)) return ''
  return JSON.stringify([item.date, municipality, item.brotherhoodHref, venue])
}

function comparableTime(value) {
  return normalize(value).replace(/^(\d):/, '0$1:').replace(/\s*(?:h\.?|horas?)$/, '')
}

function sameCouncilEvent(entry, candidate) {
  return Boolean(entry.isCult !== candidate.isCult
    && entry.councilKey && entry.councilKey === candidate.councilKey
    && (!entry.publicTime || !candidate.publicTime || entry.publicTime === candidate.publicTime))
}

export function buildProvincialViaCrucis({ extraordinary = [], ordinary = [], devotions = [], today }) {
  const events = []
  const canonicalIndices = new Map()
  for (const [source, items] of [['outing', extraordinary], ['outing', ordinary], ['cult', devotions]]) {
    for (const item of items) {
      const title = normalize(item.title)
      const municipality = normalize(item.municipality)
      if (item.scope !== 'province' || normalize(item.province) !== 'sevilla' || !municipality || municipality === 'sevilla') continue
      if (!EVENT_STATUSES.has(item.eventStatus) || item.isCancelled || item.isPostponed || item.isPast) continue
      if (!item.date || (item.endDate || item.returnDate || item.date) < today) continue
      if (!VIA_CRUCIS.test(normalize(item.outingType || item.devotionType)) && !/^(?:solemne\s+)?via[\s-]*crucis\b/.test(title)) continue

      const isCouncil = /^consejo\b/.test(normalize(item.organizerName))
        || /^(?:solemne\s+)?via[\s-]*crucis(?:\s+penitencial)?\s+(?:del|organizado por el)\s+consejo\b/.test(title)
      const classification = isCouncil ? 'Consejo' : /^hermandad\b/.test(normalize(item.organizerName))
        || /^(?:solemne\s+)?via[\s-]*crucis(?:\s+penitencial)?\s+(?:de la|organizado por la)\s+hermandad\b/.test(title) ? 'Hermandad' : ''
      const confirmed = source === 'cult' || (item.confirmation === 'confirmed' && item.datePrecision === 'day')
      const canonicalKey = item.id ? `${source}:${item.id}` : ''
      const venue = item.place || item.destination || ''
      const councilKey = isCouncil ? councilFingerprint(item, title, municipality, normalize(venue)) : ''
      const publicTime = comparableTime(item.departureTime || item.timeText || '')
      const key = canonicalKey || `${source}:${item.date}:${municipality}:${events.length}`
      const entry = {
        key,
        canonicalKey,
        councilKey,
        publicTime,
        title: item.title,
        date: item.date,
        datePrecision: item.datePrecision || 'day',
        confirmed,
        classification,
        municipality: item.municipality,
        brotherhoodName: item.brotherhoodName || '',
        brotherhoodHref: item.brotherhoodHref || '',
        detailHref: item.detailHref || '',
        place: item.place || item.destination || item.origin || '',
        time: confirmed ? (item.departureTime || item.timeText || '') : '',
        route: confirmed ? item.routeSummary || '' : '',
        isCult: source === 'cult',
      }
      const index = canonicalKey ? canonicalIndices.get(canonicalKey) : undefined
      if (index === undefined) {
        if (canonicalKey) canonicalIndices.set(canonicalKey, events.length)
        events.push(entry)
      } else if (!events[index].confirmed && confirmed) events[index] = entry
    }
  }

  // Match aliases only when both sides point to one another uniquely.
  // Two cults at the same venue must not both disappear into an undated schedule.
  const councilMatches = events.map((entry) => entry.councilKey
    ? events.flatMap((other, index) => sameCouncilEvent(entry, other) ? [index] : [])
    : [])
  return events.filter((entry, index) => {
    const matches = councilMatches[index]
    if (matches.length !== 1 || councilMatches[matches[0]].length !== 1) return true
    const other = events[matches[0]]
    return entry.confirmed !== other.confirmed ? entry.confirmed : !entry.isCult
  }).map(({ canonicalKey, councilKey, publicTime, ...event }) => event)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'))
}
