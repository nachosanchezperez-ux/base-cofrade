const VIA_CRUCIS = /\bvia[\s-]*crucis\b/
const EVENT_STATUSES = new Set(['announced', 'rescheduled'])

function normalize(value = '') {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
}

export function buildProvincialViaCrucis({ extraordinary = [], ordinary = [], devotions = [], today }) {
  const events = new Map()
  for (const [source, items] of [['outing', extraordinary], ['outing', ordinary], ['cult', devotions]]) {
    for (const item of items) {
      const title = normalize(item.title)
      const municipality = normalize(item.municipality)
      if (item.scope !== 'province' || normalize(item.province) !== 'sevilla' || !municipality || municipality === 'sevilla') continue
      if (!EVENT_STATUSES.has(item.eventStatus) || item.isCancelled || item.isPostponed || item.isPast) continue
      if (!item.date || (item.endDate || item.returnDate || item.date) < today) continue
      if (!VIA_CRUCIS.test(normalize(item.outingType || item.devotionType)) && !/^via[\s-]*crucis\b/.test(title)) continue

      const isCouncil = /\bconsejo\b/.test(normalize(item.organizerName)) || /^via[\s-]*crucis\s+del\s+consejo\b/.test(title)
      const classification = isCouncil ? 'Consejo' : source === 'cult'
        || /\bhermandad\b/.test(normalize(item.organizerName))
        || /^via[\s-]*crucis\s+de\s+la\s+hermandad\b/.test(title) ? 'Hermandad' : ''
      const confirmed = source === 'cult' || (item.confirmation === 'confirmed' && item.datePrecision === 'day')
      const key = [item.date, municipality, title, classification === 'Consejo' ? 'consejo' : item.brotherhoodHref || normalize(item.brotherhoodName)].join('|')
      const entry = {
        key,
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
      const previous = events.get(key)
      if (!previous || (!previous.confirmed && confirmed) || (previous.isCult && source === 'outing' && confirmed)) events.set(key, entry)
    }
  }
  return [...events.values()].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'))
}
