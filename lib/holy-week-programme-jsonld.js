// Datos estructurados del programa de mano 2027: un Event por salida
// procesional, el ItemList del orden de paso de cada jornada y las migas.
//
// Honestidad con los horarios: mientras el Consejo no publique los de 2027, el
// Event lleva solo la fecha (sin hora) y la descripción lo dice; los horarios de
// 2026 aparecen solo como referencia, nunca como startDate.
//
// Módulo puro para probarlo con node --test.
import { absoluteUrl, organizationJsonLdRef } from './seo.js'
import { PROGRAMME_YEAR, REFERENCE_YEAR, dayPath, madridOffset } from './holy-week-programme.js'

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

// «de el Baratillo» → «del Baratillo».
function ofName(sentenceName = '') {
  return `de ${text(sentenceName)}`.replace(/^de el /, 'del ')
}

export function programmeItemAnchor(day, item) {
  return `${day.id}--${item.key}`
}

export function programmeItemUrl(day, item) {
  return absoluteUrl(`${dayPath(day.id)}#${programmeItemAnchor(day, item)}`)
}

function isProvince(item) {
  return item?.scope === 'provincia'
}

export function programmeEventName(day, item) {
  const kind = day.kind === 'visperas' ? 'Salida procesional' : 'Estación de penitencia'
  // Provincia: el pueblo en el nombre (SEO local: «… · Jueves Santo 2027 en Écija»).
  const where = isProvince(item) && item.municipality ? ` en ${text(item.municipality)}` : ''
  return `${kind} ${ofName(item.sentenceName || item.name)} · ${day.name} ${PROGRAMME_YEAR}${where}`
}

// Provincia: sin orden del Consejo; la jornada es la suya de cada año.
function provinceEventDescription(day, item) {
  const parts = [`Semana Santa de ${text(item.municipality)} ${PROGRAMME_YEAR}: ${day.name}.`]
  if (item.timesSource === 'oficial' && item.departure) {
    parts.push(`Horario oficial de ${PROGRAMME_YEAR}: salida a las ${item.departure}${item.arrival ? ` y entrada a las ${item.arrival}` : ''}.`)
    return parts.join(' ')
  }
  parts.push(`Horario de ${PROGRAMME_YEAR} pendiente de publicación.`)
  if (item.departure) parts.push(`Referencia ${REFERENCE_YEAR}: salida a las ${item.departure}${item.arrival ? ` y entrada a las ${item.arrival}` : ''}.`)
  return parts.join(' ')
}

export function programmeEventDescription(day, item) {
  if (isProvince(item)) return provinceEventDescription(day, item)
  const parts = []
  if (day.status === 'pending') parts.push(`El Consejo aún no ha aprobado el orden de paso del ${day.name} de ${PROGRAMME_YEAR}.`)
  if (day.status === 'reference2026') parts.push(`Puesto según el orden de ${REFERENCE_YEAR}, a falta del de ${PROGRAMME_YEAR}.`)
  if (item.position && day.status === 'approved') parts.push(`Puesto ${item.position} en el orden de paso por la Carrera Oficial.`)
  if (item.timesSource === 'oficial' && item.departure) {
    parts.push(`Horario oficial de ${PROGRAMME_YEAR}: salida a las ${item.departure}${item.campana ? `, venia en la Campana a las ${item.campana}` : ''}${item.arrival ? ` y entrada a las ${item.arrival}` : ''}.`)
    return parts.join(' ')
  }
  parts.push(`Horario de ${PROGRAMME_YEAR} pendiente de publicación.`)
  if (item.departure) {
    const source = item.timesSource === 'consejo' ? ' (nómina del Consejo)' : ''
    parts.push(`Referencia ${REFERENCE_YEAR}${source}: salida a las ${item.departure}${item.arrival ? ` y entrada a las ${item.arrival}` : ''}.`)
  }
  return parts.join(' ')
}

function bandsOf(item) {
  const seen = new Set()
  const bands = []
  for (const step of item.cortejo || []) {
    for (const band of step.bands || []) {
      // La banda de 2026 de referencia no se anuncia como intérprete de 2027.
      if (band.reference || seen.has(band.slug)) continue
      seen.add(band.slug)
      bands.push(band)
    }
  }
  return bands
}

export function programmeEventDates(day, item) {
  if (item.timesSource !== 'oficial' || !item.departure || !day.date) return { startDate: day.date }
  const start = `${day.date}T${item.departure}:00${madridOffset(day.date, item.departure)}`
  if (!item.arrival || item.arrival < item.departure) return { startDate: start }
  return { startDate: start, endDate: `${day.date}T${item.arrival}:00${madridOffset(day.date, item.arrival)}` }
}

export function programmeEventJsonLd(day, item) {
  const performers = bandsOf(item).map((band) => ({
    '@type': 'MusicGroup',
    name: band.name,
    url: absoluteUrl(band.href),
  }))
  return {
    '@type': 'Event',
    '@id': `${programmeItemUrl(day, item)}-evento`,
    name: programmeEventName(day, item),
    url: programmeItemUrl(day, item),
    // Con horario oficial de 2027, fecha y hora; si no, solo la fecha.
    ...programmeEventDates(day, item),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    description: programmeEventDescription(day, item),
    image: [absoluteUrl(item.crestPath || `${dayPath(day.id)}/opengraph-image`)],
    location: {
      '@type': 'Place',
      name: text(item.origin) || text(item.municipality) || 'Sevilla',
      address: {
        '@type': 'PostalAddress',
        addressLocality: isProvince(item) ? text(item.municipality) || 'Sevilla' : 'Sevilla',
        addressRegion: 'Sevilla',
        addressCountry: 'ES',
      },
    },
    organizer: organizationJsonLdRef({ name: text(item.officialName || item.parentName || item.name), path: item.href }),
    ...(performers.length ? { performer: performers } : {}),
  }
}

export function programmeItemListJsonLd(day, items = []) {
  return {
    '@type': 'ItemList',
    '@id': `${absoluteUrl(dayPath(day.id))}#orden`,
    name: day.status === 'pending'
      ? `Hermandades del ${day.name} ${PROGRAMME_YEAR} (orden de paso pendiente)`
      : day.kind === 'visperas'
        ? `${day.name} ${PROGRAMME_YEAR}: hermandades por hora de salida (referencia ${REFERENCE_YEAR})`
        : `Orden de paso del ${day.name} ${PROGRAMME_YEAR}${day.status === 'reference2026' ? ` (referencia ${REFERENCE_YEAR})` : ''}`,
    itemListOrder: day.status === 'pending'
      ? 'https://schema.org/ItemListUnordered'
      : 'https://schema.org/ItemListOrderAscending',
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: programmeItemUrl(day, item),
    })),
  }
}

// Hermandades de la provincia de la jornada, por municipio y hora de salida.
// Fuera las de jornada por confirmar (viernes sin hora ni tipo): no se publica
// una fecha que no consta.
export function provinceEventItems(provinceItems = []) {
  return (Array.isArray(provinceItems) ? provinceItems : []).filter((item) => isProvince(item) && item.municipality && !item.uncertainDay)
}

export function programmeProvinceItemListJsonLd(day, items = []) {
  return {
    '@type': 'ItemList',
    '@id': `${absoluteUrl(dayPath(day.id))}#provincia`,
    name: `${day.name} ${PROGRAMME_YEAR} en la provincia de Sevilla`,
    itemListOrder: 'https://schema.org/ItemListUnordered',
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: `${item.name} (${text(item.municipality)})`,
      url: programmeItemUrl(day, item),
    })),
  }
}

export function programmeDayJsonLd(day, items = [], provinceItems = []) {
  const province = provinceEventItems(provinceItems)
  return {
    '@context': 'https://schema.org',
    '@graph': [
      programmeItemListJsonLd(day, items),
      ...items.map((item) => programmeEventJsonLd(day, item)),
      ...(province.length ? [
        programmeProvinceItemListJsonLd(day, province),
        ...province.map((item) => programmeEventJsonLd(day, item)),
      ] : []),
    ],
  }
}
