// Mi Hilo (HC-RECURRENCIA-365-01): agenda y novedades de lo que el usuario sigue
// en este navegador (hermandades, bandas y localidades), sin registro.
//
// El servidor prepara una lista compacta de próximas citas con los mismos datos
// en caché que la Agenda y las Igualás (sin consultas nuevas). El navegador la
// cruza con lo seguido (localStorage): nada personal sale del móvil.
// Módulo puro, con imports relativos, para probarlo con node --test.
import { agendaMunicipalityRouteSlug } from './agenda-cofrade-location.js'
import { isAgendaItemOver, agendaSortTime } from './agenda-clock.js'
import { addAgendaDays, agendaWeekendRange } from './municipality-temporal.js'
import { agendaItemSharePath, crewEventSharePath } from './share.js'

export const MI_HILO_HORIZON_DAYS = 120
export const MI_HILO_UPCOMING_PREVIEW = 12

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
const dateKey = (value = '') => (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : '')

function slugFrom(prefix, href = '') {
  const match = new RegExp(`^/${prefix}/([a-z0-9]+(?:-[a-z0-9]+)*)/?(?:[#?].*)?$`).exec(String(href || '').trim())
  return match ? match[1] : ''
}

export const brotherhoodSlugOf = (href) => slugFrom('hermandades', href)
export const bandSlugOf = (href) => slugFrom('bandas', href)
export const municipalitySlugOf = (href) => slugFrom('agenda-cofrade/localidad', href)

function addEntity(list, type, slug, name) {
  if (!SLUG.test(slug) || list.some((entity) => entity.type === type && entity.slug === slug)) return
  list.push({ type, slug, name: text(name).slice(0, 120) || slug })
}

// Hermandades y bandas verificadas de un acto: solo las que enlazan a su ficha.
function agendaEntities(item = {}) {
  const entities = []
  const organizerName = text(item.organizer)
  addEntity(entities, 'brotherhood', brotherhoodSlugOf(item.organizerHref), organizerName)
  addEntity(entities, 'brotherhood', brotherhoodSlugOf(item.relatedBrotherhoodHref), item.relatedBrotherhoodName)
  for (const band of [...(Array.isArray(item.bands) ? item.bands : []), ...(Array.isArray(item.music) ? item.music : [])]) {
    addEntity(entities, 'band', bandSlugOf(band?.href), band?.name)
  }
  // Concierto de una sola banda: la organizadora es la banda.
  if (!entities.some((entity) => entity.type === 'band')) addEntity(entities, 'band', bandSlugOf(item.organizerHref), organizerName)
  return entities
}

function daySchedules(item = {}) {
  return (Array.isArray(item.daySchedules) ? item.daySchedules : [])
    .filter((entry) => dateKey(entry?.celebrationDate))
    .map((entry) => ({ celebrationDate: entry.celebrationDate, startTime: text(entry.startTime).slice(0, 5), timeText: text(entry.timeText).slice(0, 80) }))
}

function compactEntry(entry) {
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== '' && value !== false && value !== null && value !== undefined && !(Array.isArray(value) && !value.length)))
}

export function miHiloAgendaEntry(item = {}) {
  const municipality = text(item.municipality)
  return compactEntry({
    key: text(item.key || `${item.category}:${item.id}`),
    title: text(item.title) || 'Acto cofrade',
    kind: text(item.categoryLabel),
    category: text(item.category),
    date: dateKey(item.date),
    endDate: dateKey(item.endDate),
    startTime: text(item.startTime).slice(0, 5),
    endTime: text(item.endTime).slice(0, 5),
    timeText: text(item.timeText).slice(0, 80),
    daySchedules: daySchedules(item),
    href: item.jointProgramme?.length ? text(item.href) : agendaItemSharePath(item),
    place: text(item.place).slice(0, 120),
    municipality,
    municipalitySlug: agendaMunicipalityRouteSlug(municipality),
    entities: agendaEntities(item),
    extraordinary: Boolean(item.extraordinaryKind || item.isExtraordinary),
    status: text(item.scheduleStatusLabel).slice(0, 60),
  })
}

export function miHiloCrewEntry(event = {}) {
  const municipality = text(event.municipality)
  const entities = []
  addEntity(entities, 'brotherhood', brotherhoodSlugOf(event.brotherhoodHref), event.brotherhoodName)
  return compactEntry({
    key: `crew:${event.id}`,
    title: text(event.title) || 'Convocatoria de cuadrilla',
    kind: text(event.eventTypeLabel) || 'Igualá o ensayo',
    category: 'crew',
    date: dateKey(event.date),
    startTime: text(event.startTime).slice(0, 5),
    endTime: text(event.endTime).slice(0, 5),
    timeText: text(event.timeText).slice(0, 80),
    href: crewEventSharePath(event, Boolean(event.detailHref)),
    place: text(event.location).slice(0, 120),
    municipality,
    municipalitySlug: agendaMunicipalityRouteSlug(municipality),
    entities,
  })
}

function sortKey(entry, today) {
  const date = entry.date || '9999-12-31'
  const effective = today && date < today && (entry.endDate || date) >= today ? today : date
  return `${effective}T${agendaSortTime(entry, effective)}`
}

// Lista compacta de próximas citas (servidor). Un acto aparece una sola vez,
// aunque coincida con varias entidades. Sin cancelados ni terminados.
export function buildMiHiloAgenda({ agendaItems = [], crewEvents = [], today = '', now = new Date(), horizonDays = MI_HILO_HORIZON_DAYS } = {}) {
  const limit = addAgendaDays(today, horizonDays) || '9999-12-31'
  const candidates = [
    ...agendaItems.filter((item) => item?.isUpcoming && !item?.isCancelled).map(miHiloAgendaEntry),
    ...crewEvents.filter((event) => event?.isUpcoming && !event?.isCancelled && event?.eventStatus !== 'cancelled').map(miHiloCrewEntry),
  ]
  const seen = new Set()
  return candidates
    .filter((entry) => {
      if (!entry.key || !entry.date || entry.date > limit || seen.has(entry.key)) return false
      if (!entry.entities?.length && !entry.municipalitySlug) return false
      if (isAgendaItemOver(entry, now)) return false
      seen.add(entry.key)
      return true
    })
    .sort((first, second) => sortKey(first, today).localeCompare(sortKey(second, today)) || first.key.localeCompare(second.key))
}

function followSets({ brotherhoods = [], bands = [], municipalities = [] } = {}) {
  return {
    brotherhood: new Map(brotherhoods.map((item) => [item.slug, item.name])),
    band: new Map(bands.map((item) => [item.slug, item.name])),
    municipality: new Map(municipalities.map((item) => [item.slug, item.name])),
  }
}

export function miHiloFollowCount(follows = {}) {
  return (follows.brotherhoods?.length || 0) + (follows.bands?.length || 0) + (follows.municipalities?.length || 0)
}

// Citas que tocan lo seguido, con el motivo (qué entidad seguida aparece).
// Una cita con varias entidades seguidas sale una vez, con todos sus motivos.
export function matchMiHiloAgenda(entries = [], follows = {}, now = new Date()) {
  const sets = followSets(follows)
  const seen = new Set()
  const result = []
  for (const entry of entries) {
    if (!entry?.key || seen.has(entry.key)) continue
    const reasons = []
    for (const entity of entry.entities || []) {
      if (sets[entity.type]?.has(entity.slug)) reasons.push({ type: entity.type, slug: entity.slug, name: entity.name || sets[entity.type].get(entity.slug) })
    }
    if (entry.municipalitySlug && sets.municipality.has(entry.municipalitySlug)) {
      reasons.push({ type: 'municipality', slug: entry.municipalitySlug, name: sets.municipality.get(entry.municipalitySlug) || entry.municipality })
    }
    if (!reasons.length || isAgendaItemOver(entry, now)) continue
    seen.add(entry.key)
    result.push({ ...entry, reasons })
  }
  return result
}

export const MI_HILO_BUCKETS = Object.freeze([
  { key: 'today', label: 'Hoy' },
  { key: 'tomorrow', label: 'Mañana' },
  { key: 'weekend', label: 'Este fin de semana' },
  { key: 'upcoming', label: 'Próximas citas' },
])

// Hoy, mañana, fin de semana (lo que quede tras hoy y mañana) y próximas.
// Un besamanos que empezó ayer y sigue hoy cuenta como de hoy.
export function groupMiHiloAgenda(matched = [], today = '') {
  const tomorrow = addAgendaDays(today, 1)
  const [saturday, sunday] = agendaWeekendRange(today)
  const buckets = new Map(MI_HILO_BUCKETS.map((bucket) => [bucket.key, []]))
  for (const entry of matched) {
    const end = entry.endDate || entry.date
    const effective = entry.date < today && end >= today ? today : entry.date
    let key = 'upcoming'
    if (effective === today) key = 'today'
    else if (effective === tomorrow) key = 'tomorrow'
    else if (effective === saturday || effective === sunday) key = 'weekend'
    buckets.get(key).push({ ...entry, effectiveDate: effective })
  }
  return MI_HILO_BUCKETS.map((bucket) => ({ ...bucket, items: buckets.get(bucket.key) }))
}

// Novedades (mismo feed que la campana de Novedades) que tocan lo seguido.
export function matchMiHiloUpdates(updates = [], follows = {}) {
  const sets = followSets(follows)
  return updates.flatMap((update) => {
    const follow = update?.follow || {}
    const candidates = [
      ['brotherhood', follow.brotherhood], ['band', follow.band], ['municipality', follow.municipality],
      ['brotherhood', brotherhoodSlugOf(update?.href)], ['band', bandSlugOf(update?.href)], ['municipality', municipalitySlugOf(update?.href)],
    ]
    const reasons = []
    for (const [type, slug] of candidates) {
      if (slug && sets[type].has(slug) && !reasons.some((reason) => reason.type === type && reason.slug === slug)) {
        reasons.push({ type, slug, name: sets[type].get(slug) })
      }
    }
    return reasons.length ? [{ ...update, reasons }] : []
  })
}

// Para el estado vacío: hermandades y localidades con más citas en las dos
// próximas semanas. Solo entidades con ficha o guía; nada inventado.
export function miHiloSuggestions(entries = [], { today = '', days = 14, limit = 6 } = {}) {
  const until = addAgendaDays(today, days) || '9999-12-31'
  const brotherhoods = new Map()
  const municipalities = new Map()
  for (const entry of entries) {
    if (!entry?.date || entry.date > until) continue
    for (const entity of entry.entities || []) {
      if (entity.type !== 'brotherhood') continue
      const current = brotherhoods.get(entity.slug) || { slug: entity.slug, name: entity.name, municipality: entry.municipality || '', count: 0 }
      current.count += 1
      brotherhoods.set(entity.slug, current)
    }
    if (entry.municipalitySlug) {
      const current = municipalities.get(entry.municipalitySlug) || {
        slug: entry.municipalitySlug,
        name: entry.municipalitySlug === 'sevilla-capital' ? 'Sevilla capital' : entry.municipality,
        count: 0,
      }
      current.count += 1
      municipalities.set(entry.municipalitySlug, current)
    }
  }
  const top = (map) => [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es')).slice(0, limit)
  return { brotherhoods: top(brotherhoods), municipalities: top(municipalities) }
}

export const MI_HILO_ENTITY_HREF = Object.freeze({
  brotherhood: (slug) => `/hermandades/${slug}`,
  band: (slug) => `/bandas/${slug}`,
  municipality: (slug) => `/agenda-cofrade/localidad/${slug}`,
})

// Retorno a Mi Hilo (HC-MI-HILO-RETENTION-01). Solo se guarda en el navegador la
// fecha de la última apertura (ningún identificador) y se mide cuánto tardó en
// volver, por tramos: permite seguir la recurrencia sin cohortes de GA4.
export const MI_HILO_LAST_OPEN_KEY = 'hc:mi-hilo:ultima-apertura:v1'

export function miHiloReturnBucket(lastOpenDay = '', today = '') {
  if (!dateKey(today)) return ''
  if (!dateKey(lastOpenDay) || lastOpenDay > today) return 'primera'
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${lastOpenDay}T12:00:00Z`)) / 86_400_000)
  if (days === 0) return 'mismo_dia'
  if (days <= 7) return '1_7_dias'
  if (days <= 30) return '8_30_dias'
  return 'mas_30_dias'
}
