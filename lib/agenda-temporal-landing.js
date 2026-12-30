import { getProcessionLiveState } from './procession-live-status.js'
import { agendaMunicipalityRouteSlug } from './agenda-cofrade-location.js'
import { addAgendaDays, agendaWeekendRange } from './municipality-temporal.js'
import { withAgendaTemporalDay } from './agenda-temporal-display.js'
import { agendaSortTime, isAgendaItemOver } from './agenda-clock.js'
import { agendaBrotherhoodHref, agendaEntityLinks } from './agenda-entity-links.js'
import { agendaItemSharePath } from './share.js'
import { agendaPriorityTier } from './agenda-priority.js'
import { adventSeason } from './advent-season.js'
import { cuaresmaSeason } from './cuaresma-season.js'
import { INMACULADA_ROUTE_PATH, inmaculadaWindow, isKissingDevotionItem } from './inmaculada-route.js'

const CATEGORY_META = [
  { key: 'processions', label: 'Procesiones' },
  { key: 'transfers', label: 'Traslados' },
  { key: 'rosaries', label: 'Rosarios públicos' },
  { key: 'romeries', label: 'Romerías' },
  { key: 'devotions', label: 'Cultos y besamanos' },
  { key: 'concerts', label: 'Conciertos' },
]

export const TEMPORAL_AGENDA_PAGES = {
  today: {
    slug: 'hoy',
    title: 'Procesiones y actos cofrades de hoy en Sevilla',
    heading: 'Qué ver hoy en Sevilla y su provincia',
    // H2 que describen su bloque (antes «Encuentra tu acto» y «Todas las citas»).
    filterHeading: 'Actos de hoy por zona y tipo',
    listHeading: 'Todos los actos cofrades de hoy',
    eyebrow: 'Hoy · Agenda Cofrade',
    description: 'Procesiones, romerías, rosarios, besamanos, besapiés, traslados y conciertos documentados para hoy en Sevilla capital y su provincia.',
  },
  tomorrow: {
    slug: 'manana',
    title: 'Procesiones y actos cofrades de mañana en Sevilla',
    heading: 'Qué ver mañana en Sevilla y su provincia',
    filterHeading: 'Actos de mañana por zona y tipo',
    listHeading: 'Todos los actos cofrades de mañana',
    eyebrow: 'Mañana · Agenda Cofrade',
    description: 'Agenda cofrade de mañana en Sevilla capital y su provincia: actos públicos documentados, municipios con actividad y entidades relacionadas.',
  },
  weekend: {
    slug: 'fin-de-semana',
    title: 'Procesiones y actos cofrades del fin de semana en Sevilla',
    heading: 'Qué ver este fin de semana en Sevilla y su provincia',
    filterHeading: 'Actos del fin de semana por zona y tipo',
    listHeading: 'Todos los actos cofrades del fin de semana',
    eyebrow: 'Fin de semana · Agenda Cofrade',
    description: 'Agenda cofrade del fin de semana en Sevilla y su provincia, con procesiones, romerías, cultos, rosarios, traslados, conciertos y municipios con actividad.',
  },
  advent: {
    slug: 'adviento',
    title: 'Adviento y Navidad cofrade en Sevilla',
    heading: 'Adviento y Navidad cofrade en Sevilla y su provincia',
    filterHeading: 'Actos de Adviento y Navidad por zona y tipo',
    listHeading: 'Todos los actos cofrades de Adviento y Navidad',
    eyebrow: 'Adviento · Agenda Cofrade',
    description: 'La Inmaculada, la Esperanza del 18 de diciembre y la Navidad cofrade en Sevilla y su provincia: triduos, besamanos, funciones y conciertos documentados, día a día.',
  },
  cuaresma: {
    slug: 'cuaresma',
    title: 'Cuaresma en Sevilla y provincia: calendario de cultos',
    heading: 'Cuaresma en Sevilla y su provincia',
    filterHeading: 'Cultos y actos de Cuaresma por zona y tipo',
    listHeading: 'Todos los actos cofrades de Cuaresma',
    eyebrow: 'Cuaresma · Agenda Cofrade',
    emptyHeading: 'Aún no hay actos de Cuaresma documentados',
    description: 'Agenda de Cuaresma en Sevilla capital y provincia: quinarios, triduos, septenarios, besamanos, besapiés, vía crucis, conciertos y traslados, hasta el Sábado de Pasión.',
  },
  // Páginas por tipo de acto (29/11/2026): permanentes, sin URL por acto. Reúnen
  // los próximos actos de un tipo en orden de calendario; los filtros
  // ?categoria= de la Agenda siguen sin indexar.
  rosaries: {
    slug: 'rosarios',
    kind: true,
    title: 'Rosarios y traslados en Sevilla y su provincia',
    heading: 'Rosarios y traslados en Sevilla y su provincia',
    filterHeading: 'Rosarios y traslados por zona y tipo',
    listHeading: 'Próximos rosarios y traslados en Sevilla y su provincia',
    eyebrow: 'Rosarios y traslados · Agenda Cofrade',
    shortLabel: 'Rosarios y traslados',
    nouns: ['acto anunciado', 'actos anunciados'],
    emptyHeading: 'No hay rosarios ni traslados anunciados ahora mismo',
    description: 'Rosarios de la Aurora, vespertinos y traslados de hermandades de Sevilla capital y provincia: fechas, horarios, recorridos y acompañamientos musicales.',
  },
  besamanos: {
    slug: 'besamanos',
    kind: true,
    title: 'Besamanos y besapiés en Sevilla y su provincia',
    heading: 'Besamanos y besapiés en Sevilla y su provincia',
    filterHeading: 'Besamanos por zona y tipo',
    listHeading: 'Próximos besamanos y besapiés en Sevilla y su provincia',
    eyebrow: 'Besamanos · Agenda Cofrade',
    shortLabel: 'Besamanos',
    nouns: ['besamanos o besapiés anunciado', 'besamanos y besapiés anunciados'],
    emptyHeading: 'No hay besamanos anunciados ahora mismo',
    description: 'Próximos besamanos y besapiés de las hermandades de Sevilla capital y su provincia: imagen, templo, días y horarios, en orden de calendario.',
  },
}

const KIND_MATCHERS = {
  rosaries: (item) => ['rosaries', 'transfers'].includes(item?.category),
  besamanos: (item) => isKissingDevotionItem(item),
}

export function isKindPeriod(period = '') {
  return Boolean(TEMPORAL_AGENDA_PAGES[period]?.kind)
}

// Rango de fechas de los periodos de varios días (fin de semana y Adviento).
// En Adviento se muestra de hoy (o del primer domingo de Adviento) a la Epifanía.
export function agendaPeriodRange(period = '', today = '') {
  if (period === 'weekend') return agendaWeekendRange(today)
  if (period === 'cuaresma') {
    const season = cuaresmaSeason(today)
    return season ? [today > season.start ? today : season.start, season.end] : ['', '']
  }
  if (period === 'advent') {
    const season = adventSeason(today)
    if (!season) return ['', '']
    return [today > season.start ? today : season.start, season.end]
  }
  return ['', '']
}

function dateKey(value = '') {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : ''
}

// Por día y por hora real: «Tras la Misa de 10:00» va a las 10:00, no al final.
// Día, después prioridad (#agenda-prioridad) y después hora.
function compareItems(first, second) {
  return `${first?.temporalDate || first?.date || '9999-12-31'}|${agendaPriorityTier(first)}|${agendaSortTime(first)}`
    .localeCompare(`${second?.temporalDate || second?.date || '9999-12-31'}|${agendaPriorityTier(second)}|${agendaSortTime(second)}`)
}

function overlapsDay(item, day = '') {
  const start = dateKey(item?.date)
  const target = dateKey(day)
  if (!start || !target) return false
  const end = dateKey(item?.endDate) || start
  return start <= target && end >= target
}

function overlapsRange(item, start = '', end = '') {
  const itemStart = dateKey(item?.date)
  const rangeStart = dateKey(start)
  const rangeEnd = dateKey(end)
  if (!itemStart || !rangeStart || !rangeEnd) return false
  const itemEnd = dateKey(item?.endDate) || itemStart
  return itemStart <= rangeEnd && itemEnd >= rangeStart
}

function formatDate(value = '', options = {}) {
  const key = dateKey(value)
  if (!key) return ''
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    ...options,
  }).format(new Date(`${key}T12:00:00Z`))
}

function dateCaption(period, today) {
  if (period === 'today') {
    const label = formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : ''
  }

  if (period === 'tomorrow') {
    const tomorrow = addAgendaDays(today, 1)
    const label = formatDate(tomorrow, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : ''
  }

  const [start, end] = agendaPeriodRange(period, today)
  const startLabel = formatDate(start, { weekday: 'long', day: 'numeric', month: 'long' })
  const endLabel = formatDate(end, { weekday: 'long', day: 'numeric', month: 'long' })
  return startLabel && endLabel ? `${startLabel} · ${endLabel}` : ''
}

function continuesOvernight(item, today, now) {
  return Boolean(now && item.date < today && ['processions', 'transfers', 'rosaries'].includes(item.category)
    && getProcessionLiveState(item, now).isLive)
}

function matchesPeriod(item, period, today, now) {
  if (!item?.isUpcoming || item?.isCancelled) return false
  if (isKindPeriod(period)) return KIND_MATCHERS[period](item)
  if (period === 'today') return overlapsDay(item, today) || continuesOvernight(item, today, now)
  if (period === 'tomorrow') return overlapsDay(item, addAgendaDays(today, 1))
  if (period === 'weekend' || period === 'advent' || period === 'cuaresma') {
    const [start, end] = agendaPeriodRange(period, today)
    return overlapsRange(item, start, end)
  }
  return false
}

function calendarMeta(item) {
  const href = String(item?.categoryHref || '')
  if (href.startsWith('/procesiones-de-gloria')) return { label: 'Glorias', href: '/procesiones-de-gloria' }
  if (href.startsWith('/extraordinarias')) return { label: 'Extraordinarias', href: '/extraordinarias' }
  return { label: 'Agenda Cofrade', href: '/agenda-cofrade' }
}


function displayItem(item, day) {
  const calendar = calendarMeta(item)
  return {
    ...withAgendaTemporalDay(item, day),
    displayKey: `${item.key || item.id}@${day}`,
    calendarLabel: calendar.label,
    calendarHref: calendar.href,
    brotherhoodHref: agendaBrotherhoodHref(item),
    entityLinks: agendaEntityLinks(item),
    // Acción principal (#1264): el propio acto, en su página conservada o en su
    // tarjeta de la Agenda, que abre el detalle. Nunca la ficha de una entidad.
    eventHref: agendaItemSharePath(item),
  }
}

// Días del periodo en los que se celebra el acto. Un besamanos de sábado y
// domingo aparece en los dos días del fin de semana, con el horario de cada uno.
function periodDays(item, period, today) {
  // Páginas por tipo: cada acto una vez, en su primer día pendiente (un
  // besamanos que ya empezó aparece hoy).
  if (isKindPeriod(period)) {
    const start = dateKey(item?.date)
    return [start && start > today ? start : today]
  }
  if (period === 'today') return [today]
  if (period === 'tomorrow') return [addAgendaDays(today, 1)]
  if (period === 'cuaresma') {
    const [start, end] = agendaPeriodRange(period, today)
    const from = dateKey(item?.date) > start ? dateKey(item?.date) : start
    const last = dateKey(item?.endDate) || dateKey(item?.date)
    const to = last < end ? last : end
    const days = []
    // Quinarios y septenarios: cada jornada con su propio horario.
    for (let day = from; day && day <= to && days.length < 8; day = addAgendaDays(day, 1)) days.push(day)
    return days.length > 7 ? [from] : days
  }
  if (period === 'advent') {
    // Cada día del acto dentro del periodo; los de más de tres días (novenas,
    // besamanos largos), solo el primero para no llenar la temporada.
    const [start, end] = agendaPeriodRange(period, today)
    const from = dateKey(item?.date) > start ? dateKey(item?.date) : start
    const itemEnd = dateKey(item?.endDate) || dateKey(item?.date)
    const to = itemEnd < end ? itemEnd : end
    const days = []
    for (let day = from; day && day <= to && days.length < 4; day = addAgendaDays(day, 1)) days.push(day)
    return days.length > 3 ? [from] : days
  }
  const [start, end] = agendaWeekendRange(today)
  return [start, end].filter((day) => overlapsDay(item, day))
}

// Lo de hoy que ya terminó no se ofrece: se mira el día concreto de la tarjeta.
function isDayOver(entry, now) {
  if (['processions', 'transfers', 'rosaries'].includes(entry.category)) return isAgendaItemOver(entry, now)
  return isAgendaItemOver({ ...entry, date: entry.temporalDate, endDate: '' }, now)
}

function distinctCount(items = []) {
  return new Set(items.map((item) => item.key || item.id)).size
}

function municipalitySummaries(items = []) {
  const map = new Map()

  const seen = new Set()
  for (const item of items) {
    const slug = agendaMunicipalityRouteSlug(item?.municipality)
    if (!slug) continue
    // Un acto de varios días cuenta una sola vez por localidad.
    const seenKey = `${slug}|${item.key || item.id}`
    if (seen.has(seenKey)) continue
    seen.add(seenKey)
    const current = map.get(slug) || {
      slug,
      label: slug === 'sevilla-capital' ? 'Sevilla capital' : String(item.municipality || '').trim(),
      href: `/agenda-cofrade/localidad/${slug}`,
      count: 0,
      scope: slug === 'sevilla-capital' ? 'capital' : 'province',
    }
    current.count += 1
    map.set(slug, current)
  }

  return [...map.values()].sort((first, second) => {
    if (first.slug === 'sevilla-capital') return -1
    if (second.slug === 'sevilla-capital') return 1
    if (first.count !== second.count) return second.count - first.count
    return first.label.localeCompare(second.label, 'es', { sensitivity: 'base' })
  })
}

const CATEGORY_NOUNS = {
  processions: ['procesión', 'procesiones'],
  transfers: ['traslado', 'traslados'],
  rosaries: ['rosario público', 'rosarios públicos'],
  romeries: ['romería', 'romerías'],
  devotions: ['culto o besamanos', 'cultos y besamanos'],
  concerts: ['concierto', 'conciertos'],
  cults: ['culto', 'cultos'],
}

function joinSpanish(parts = []) {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`
}

function lowerFirst(value = '') {
  return value ? `${value.charAt(0).toLocaleLowerCase('es')}${value.slice(1)}` : ''
}

// Frase de hechos del periodo, solo con lo publicado: cuántos actos hay, de qué
// tipo y dónde. La leen visitantes, buscadores e IA («qué procesiones hay hoy»).
function dayPhrase(key = '', withYear = true) {
  const weekday = formatDate(key, { weekday: 'long' })
  const day = formatDate(key, { day: 'numeric' })
  const month = formatDate(key, { month: 'long' })
  const year = formatDate(key, { year: 'numeric' })
  if (!weekday || !day || !month) return ''
  return `${weekday} ${day} de ${month}${withYear && year ? ` de ${year}` : ''}`
}

// «sábado 17 y domingo 18 de octubre de 2026» o, si cambia el mes,
// «sábado 31 de octubre y domingo 1 de noviembre de 2026».
function weekendPhrase(today = '') {
  const [start, end] = agendaWeekendRange(today)
  if (!dateKey(start) || !dateKey(end)) return ''
  const sameMonth = formatDate(start, { month: 'long' }) === formatDate(end, { month: 'long' })
  const startText = sameMonth
    ? `${formatDate(start, { weekday: 'long' })} ${formatDate(start, { day: 'numeric' })}`
    : dayPhrase(start, false)
  return `${startText} y ${dayPhrase(end)}`
}

// Frase de hechos del periodo, solo con lo publicado: cuántos actos hay, de qué
// tipo y dónde. La leen visitantes, buscadores e IA («qué procesiones hay hoy»).
export function agendaTemporalSummary({ period = 'today', count = 0, categories = [], municipalities = [], today = '', withPlaces = true } = {}) {
  if (!count) return ''
  const target = period === 'tomorrow' ? addAgendaDays(today, 1) : today
  const [rangeStart, rangeEnd] = agendaPeriodRange(period, today)
  const when = period === 'today'
    ? `Hoy${dayPhrase(target) ? `, ${dayPhrase(target)},` : ''}`
    : period === 'tomorrow'
      ? `Mañana${dayPhrase(target) ? `, ${dayPhrase(target)},` : ''}`
      : ['advent', 'cuaresma'].includes(period)
        ? `Del ${dayPhrase(rangeStart, false)} al ${dayPhrase(rangeEnd)}`
        : `Este fin de semana${weekendPhrase(today) ? `, ${weekendPhrase(today)},` : ''}`
  const noun = count === 1 ? 'acto cofrade documentado' : 'actos cofrades documentados'
  const kinds = categories
    .filter((category) => CATEGORY_NOUNS[category.key] && category.count > 0)
    .map((category) => `${category.count} ${CATEGORY_NOUNS[category.key][category.count === 1 ? 0 : 1]}`)
  const counted = categories.reduce((sum, category) => sum + (CATEGORY_NOUNS[category.key] ? category.count : 0), 0)
  if (kinds.length && counted < count) kinds.push(`${count - counted} ${count - counted === 1 ? 'acto' : 'actos'} más`)
  const places = municipalities.map((entry) => entry.label).filter(Boolean)
  // Si solo sobraría una, se nombra en lugar de «y 1 localidad más».
  const shown = places.length === 5 ? places : places.slice(0, 4)
  const rest = places.length - shown.length
  const placeText = shown.length
    ? ` Hay actividad en ${joinSpanish(rest > 0 ? [...shown, `${rest} ${rest === 1 ? 'localidad' : 'localidades'} más`] : shown)}.`
    : ''
  const kindText = kinds.length > 1 || (kinds.length === 1 && counted < count) ? `: ${joinSpanish(kinds)}` : ''
  const lead = `${when} hay ${count} ${noun} en Sevilla y su provincia${kindText}.`
  return withPlaces ? `${lead}${placeText}` : lead
}

// Periodo en ISO 8601 para schema.org/temporalCoverage.
export function agendaTemporalCoverage(period = 'today', today = '') {
  if (!dateKey(today)) return ''
  if (period === 'today') return today
  if (period === 'tomorrow') return addAgendaDays(today, 1)
  const [start, end] = agendaPeriodRange(['advent','cuaresma'].includes(period) ? period : 'weekend', today)
  return start && end ? `${start}/${end}` : ''
}

// Frase de hechos de una página por tipo: cuántos hay, cuándo es el próximo y dónde.
export function agendaKindSummary({ config = {}, items = [], count = 0, municipalities = [], withPlaces = true } = {}) {
  if (!count || !config.nouns) return ''
  const next = items[0]?.temporalDate || items[0]?.date || ''
  const nextText = dayPhrase(next) ? `, el próximo el ${dayPhrase(next)}` : ''
  const lead = `Hay ${count} ${config.nouns[count === 1 ? 0 : 1]} en Sevilla y su provincia${nextText}.`
  const places = municipalities.map((entry) => entry.label).filter(Boolean)
  const shown = places.length === 5 ? places : places.slice(0, 4)
  const rest = places.length - shown.length
  const placeText = shown.length
    ? ` En ${joinSpanish(rest > 0 ? [...shown, `${rest} ${rest === 1 ? 'localidad' : 'localidades'} más`] : shown)}.`
    : ''
  return withPlaces ? `${lead}${placeText}` : lead
}

// Accesos relacionados de las páginas por tipo: la Ruta de la Inmaculada en su temporada.
function kindRelated(period, today) {
  if (period !== 'besamanos') return []
  const window = inmaculadaWindow(today)
  return window?.homeVisible
    ? [{ href: INMACULADA_ROUTE_PATH, label: 'Ruta de besamanos de la Inmaculada', copy: `Del 4 al 13 de diciembre · tu ruta en Google Maps` }]
    : []
}

export function buildAgendaTemporalLanding({ period = 'today', items = [], today = '', now = null } = {}) {
  const config = TEMPORAL_AGENDA_PAGES[period] || TEMPORAL_AGENDA_PAGES.today
  const filtered = (Array.isArray(items) ? items : [])
    .filter((item) => matchesPeriod(item, period, today, now))
    .flatMap((item) => periodDays(item, period, today).map((day) => displayItem(item, day)))
    .filter((entry) => !now || !isDayOver(entry, now))
    .sort(compareItems)

  const municipalities = municipalitySummaries(filtered)
  const categories = CATEGORY_META
    .map((category) => ({
      ...category,
      count: distinctCount(filtered.filter((item) => item.category === category.key)),
    }))
    .filter((category) => category.count > 0)

  if (isKindPeriod(period)) {
    const count = distinctCount(filtered)
    const days = filtered.map((item) => item.temporalDate || item.date).filter(Boolean)
    return {
      period,
      ...config,
      path: `/agenda-cofrade/${config.slug}`,
      dateCaption: '',
      summary: agendaKindSummary({ config, items: filtered, count, municipalities, withPlaces: false }),
      summaryWithPlaces: agendaKindSummary({ config, items: filtered, count, municipalities }),
      temporalCoverage: days.length ? `${days[0]}/${days.at(-1)}` : '',
      today,
      nowIso: now ? new Date(now).toISOString() : '',
      items: filtered,
      count,
      categories,
      municipalities,
      capitalCount: distinctCount(filtered.filter((item) => item.scope === 'capital')),
      provinceCount: distinctCount(filtered.filter((item) => item.scope === 'province')),
      queryPeriod: '',
      keyDays: [],
      related: kindRelated(period, today),
    }
  }

  const caption = dateCaption(period, today)

  return {
    period,
    ...config,
    path: `/agenda-cofrade/${config.slug}`,
    dateCaption: caption,
    // Visible (corta, para móvil) y completa con municipios (datos estructurados).
    summary: agendaTemporalSummary({ period, count: distinctCount(filtered), categories, municipalities, today, withPlaces: false }),
    summaryWithPlaces: agendaTemporalSummary({ period, count: distinctCount(filtered), categories, municipalities, today }),
    temporalCoverage: agendaTemporalCoverage(period, today),
    today,
    nowIso: now ? new Date(now).toISOString() : '',
    items: filtered,
    // Actos distintos: un acto de varios días aparece una vez por día en la lista.
    count: distinctCount(filtered),
    categories,
    municipalities,
    capitalCount: distinctCount(filtered.filter((item) => item.scope === 'capital')),
    provinceCount: distinctCount(filtered.filter((item) => item.scope === 'province')),
    // La Agenda completa no tiene filtro de Adviento: sin enlaces de filtro.
    queryPeriod: ['advent','cuaresma'].includes(period) ? '' : period,
    related: period === 'cuaresma' ? [
      { href: '/igualas-y-ensayos', label: 'Igualás y ensayos', copy: 'Calendario de costaleros por hermandad y paso' },
      { href: '/agenda-cofrade/besamanos', label: 'Besamanos y besapiés', copy: 'Consulta horarios y templos' },
      { href: '/agenda-cofrade/via-crucis', label: 'Vía Crucis de la provincia', copy: 'Consejos y hermandades, con fecha confirmada o pendiente' },
      { href: cuaresmaSeason(today)?.year === 2027 ? '/semana-santa-sevilla-2027' : '/hermandades/semana-santa', label: 'Programa de mano de Semana Santa', copy: 'Jornadas, pasos y acompañamientos' },
    ] : [],
    // Adviento: días grandes de la temporada con actos (accesos a su día).
    keyDays: period === 'advent'
      ? (adventSeason(today)?.keyDays || []).filter((day) => day.date >= today && filtered.some((item) => item.temporalDate === day.date))
      : [],
  }
}
