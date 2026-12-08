// Programa de mano 2027 en modo aplicación: horarios campo a campo, provincia
// por municipios, filtros, carga ligera para el navegador y enlaces para
// compartir.
//
// Funciones puras: se prueban con node --test.
//
// Horarios (08/12/2026): una salida de 2027 puede existir solo con la fecha (la
// central de datos la crea así para que la jornada conste). Eso no la convierte
// en horario oficial: la hora y el recorrido de 2027 mandan solo cuando están;
// si no, se muestra la referencia de 2026, campo a campo, y se dice.
import {
  PROGRAMME_DAYS,
  PROGRAMME_PATH,
  PROGRAMME_YEAR,
  REFERENCE_YEAR,
  dayPath,
  normalizeSearch,
  outingYear,
  routePoints,
  shortTime,
} from './holy-week-programme.js'
import { documentedHabits, habitShortName, habitsBeforeSteps } from './brotherhood-habits.js'

export const CAPITAL_MUNICIPALITY = { slug: 'sevilla', name: 'Sevilla' }
export const ALL_PROVINCE = 'provincia'
export const SITE_ORIGIN = 'https://hilocofrade.es'

// La Semana Santa de 2026 empezó (Viernes de Dolores) el 27 de marzo de 2026 y
// la de 2027 empieza el 19 de marzo de 2027: 357 días después (51 semanas),
// jornada por jornada y con el mismo día de la semana.
export const REFERENCE_DAY_OFFSET = 357

// ─── Horario y recorrido ────────────────────────────────────────────────────

// current: salida de PROGRAMME_YEAR (puede venir solo con la fecha).
// reference: salida de REFERENCE_YEAR.
// consejoTimes: [salida, entrada] de la nómina de vísperas de 2026 del Consejo.
export function programmeSchedule({ current = null, reference = null, consejoTimes = null } = {}) {
  const officialDeparture = shortTime(current?.departure_time)
  let times
  if (officialDeparture) {
    times = { departure: officialDeparture, arrival: shortTime(current?.return_time), timesSource: 'oficial', year: PROGRAMME_YEAR }
  } else if (consejoTimes?.[0]) {
    times = { departure: consejoTimes[0], arrival: consejoTimes[1] || '', timesSource: 'consejo', year: REFERENCE_YEAR }
  } else if (shortTime(reference?.departure_time)) {
    times = { departure: shortTime(reference.departure_time), arrival: shortTime(reference.return_time), timesSource: 'hilo', year: REFERENCE_YEAR }
  } else {
    times = { departure: '', arrival: '', timesSource: '', year: REFERENCE_YEAR }
  }

  const currentPoints = routePoints(current?.route_summary)
  const referencePoints = routePoints(reference?.route_summary)
  const route = currentPoints.length
    ? { points: currentPoints, routeSource: 'oficial' }
    : { points: referencePoints, routeSource: referencePoints.length ? 'hilo' : '' }

  return {
    ...times,
    routePoints: route.points,
    routeSource: route.routeSource,
    dateConfirmed: current?.confirmation_status === 'confirmed',
  }
}

// Rótulo corto del horario en la tarjeta: confirmado de 2027 o referencia.
export function timesStatus(item = {}) {
  if (!item.departure) return { tone: 'pending', label: 'Hora por confirmar' }
  if (item.timesSource === 'oficial') return { tone: 'oficial', label: `Oficial ${PROGRAMME_YEAR}` }
  return { tone: 'referencia', label: `Ref. ${REFERENCE_YEAR}` }
}

// Rótulo de cada bloque del detalle (horario o recorrido).
export function blockStatusLabel(item = {}, block = 'times') {
  const source = block === 'route' ? item.routeSource : item.timesSource
  if (source === 'oficial') return `Oficial ${PROGRAMME_YEAR}`
  if (block === 'times' && source === 'consejo') return `Consejo · ${REFERENCE_YEAR}`
  return `Referencia ${REFERENCE_YEAR}`
}

// ─── Jornada de una salida de la provincia ──────────────────────────────────

export function shiftIsoDate(isoDate = '', days = 0) {
  const date = new Date(`${isoDate}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return ''
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const ANY_DAY_TYPES = /(penitencia|salida procesional|procesion|viernes de dolores|sabado de pasion|domingo de ramos|lunes santo|martes santo|miercoles santo|jueves santo|madrug|viernes santo|sabado santo|resurreccion)/
const NEVER_TYPES = /(via ?crucis|traslado|besamanos|besapies|rosario|extraordinari)/
const SUNDAY_ONLY_TYPES = /(gloria|sacramental|eucarist|resurreccion)/

// Solo las salidas de Semana Santa entran en el programa: ni vía crucis ni
// traslados; las de gloria, sacramentales y de Resurrección, solo el Domingo de
// Resurrección.
export function isProgrammeOutingType(outingType = '', dayId = '') {
  const type = normalizeSearch(outingType)
  if (!type || NEVER_TYPES.test(type)) return false
  if (SUNDAY_ONLY_TYPES.test(type)) return dayId === 'domingo-de-resurreccion'
  return ANY_DAY_TYPES.test(type)
}

// Jornada de 2027 de una salida de 2027 o de 2026 (trasladada a 2027). El
// viernes se reparte entre la Madrugada y el Viernes Santo por el tipo o por la
// hora (antes de las seis, Madrugada). `fallbackTime`: hora de la referencia de
// 2026 cuando la salida de 2027 aún no la tiene.
export function programmeDayIdForOuting(outing = {}, fallbackTime = '') {
  const year = outingYear(outing)
  let date = String(outing?.outing_date || '').slice(0, 10)
  if (year === REFERENCE_YEAR) date = shiftIsoDate(date, REFERENCE_DAY_OFFSET)
  else if (year !== PROGRAMME_YEAR) return ''
  const candidates = PROGRAMME_DAYS.filter((day) => day.date === date)
  if (!candidates.length) return ''
  if (candidates.length === 1) return candidates[0].id
  const type = normalizeSearch(outing?.outing_type)
  if (type.includes('madrug')) return 'madrugada'
  if (type.includes('viernes santo')) return 'viernes-santo'
  const time = shortTime(outing?.departure_time) || shortTime(fallbackTime)
  if (!time) return ''
  return time < '06:00' ? 'madrugada' : 'viernes-santo'
}

const FRIDAY_DAYS = ['madrugada', 'viernes-santo']

// Un viernes sin hora ni tipo no dice si es Madrugada o Viernes Santo: va al
// Viernes Santo marcado como jornada por confirmar, sin inventar la hora.
function resolvedDay(outing) {
  const dayId = programmeDayIdForOuting(outing)
  if (dayId) return { dayId, uncertainDay: false }
  const year = outingYear(outing)
  const date = year === REFERENCE_YEAR ? shiftIsoDate(String(outing?.outing_date || '').slice(0, 10), REFERENCE_DAY_OFFSET) : String(outing?.outing_date || '').slice(0, 10)
  const friday = PROGRAMME_DAYS.find((day) => day.id === 'viernes-santo')?.date
  return date && date === friday ? { dayId: 'viernes-santo', uncertainDay: true } : { dayId: '', uncertainDay: false }
}

function byTime(a, b) {
  const first = shortTime(a?.departure_time) || '99:99'
  const second = shortTime(b?.departure_time) || '99:99'
  return first.localeCompare(second)
}

// Salidas de Semana Santa de una Hermandad de la provincia emparejadas por
// jornada: cada referencia de 2026 con la salida de 2027 de esa misma jornada
// (si existe). Una salida de 2027 sin referencia va sola. Devuelve
// [{ dayId, uncertainDay, current, reference }].
export function pairProvinceOutings(outings = []) {
  const list = Array.isArray(outings) ? outings : []
  const references = list
    .filter((outing) => outingYear(outing) === REFERENCE_YEAR)
    .map((outing) => ({ outing, ...resolvedDay(outing) }))
    .filter(({ outing, dayId }) => dayId && isProgrammeOutingType(outing.outing_type, dayId))
    .sort((a, b) => byTime(a.outing, b.outing))
  const pairs = references.map(({ outing, dayId, uncertainDay }) => ({ dayId, uncertainDay, current: null, reference: outing }))

  const currents = list.filter((outing) => outingYear(outing) === PROGRAMME_YEAR).sort(byTime)
  for (const outing of currents) {
    let { dayId, uncertainDay } = resolvedDay(outing)
    if (uncertainDay) {
      // Viernes sin hora: la jornada de su referencia del viernes, si solo hay una.
      const friday = pairs.filter((pair) => FRIDAY_DAYS.includes(pair.dayId))
      if (friday.length === 1) ({ dayId, uncertainDay } = friday[0])
    }
    if (!dayId || !isProgrammeOutingType(outing.outing_type, dayId)) continue
    const pair = pairs.find((candidate) => candidate.dayId === dayId && !candidate.current)
    if (pair) pair.current = outing
    else pairs.push({ dayId, uncertainDay, current: outing, reference: null })
  }
  return pairs
}

// ─── Facetas y filtros ──────────────────────────────────────────────────────

export function municipalityOf(item = {}) {
  return { slug: item.municipalitySlug || CAPITAL_MUNICIPALITY.slug, name: item.municipality || CAPITAL_MUNICIPALITY.name }
}

// Municipios de una jornada: Sevilla primero; después, la provincia por orden
// alfabético, con el número de hermandades de cada uno.
export function municipalityFacets(day = {}) {
  const capital = (day.items || []).length
  const counts = new Map()
  for (const item of day.provinceItems || []) {
    const { slug, name } = municipalityOf(item)
    const entry = counts.get(slug) || { slug, name, count: 0 }
    entry.count += 1
    counts.set(slug, entry)
  }
  const province = [...counts.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  return {
    capital: { ...CAPITAL_MUNICIPALITY, count: capital },
    province,
    provinceCount: province.reduce((total, entry) => total + entry.count, 0),
  }
}

// Hermandades que se ven con el municipio elegido: 'sevilla', 'provincia' o
// el slug de un municipio.
export function itemsForMunicipality(day = {}, municipality = CAPITAL_MUNICIPALITY.slug) {
  if (!municipality || municipality === CAPITAL_MUNICIPALITY.slug) return day.items || []
  const province = day.provinceItems || []
  if (municipality === ALL_PROVINCE) return province
  return province.filter((item) => municipalityOf(item).slug === municipality)
}

export function itemBandNames(item = {}) {
  if (Array.isArray(item.bandNames)) return item.bandNames
  const names = []
  for (const step of item.cortejo || []) {
    for (const band of step.bands || []) if (!names.includes(band.name)) names.push(band.name)
  }
  return names
}

export function itemStreets(item = {}) {
  if (Array.isArray(item.streets)) return item.streets
  return (item.legs || []).flatMap((leg) => leg.points || [])
}

// Opciones de barrio y de banda de una lista, sin repetir y ordenadas.
export function filterOptions(items = []) {
  const neighborhoods = new Set()
  const bands = new Set()
  for (const item of items) {
    if (item.neighborhood) neighborhoods.add(item.neighborhood)
    for (const name of itemBandNames(item)) bands.add(name)
  }
  const sorted = (values) => [...values].sort((a, b) => a.localeCompare(b, 'es'))
  return { neighborhoods: sorted(neighborhoods), bands: sorted(bands) }
}

export function filterItems(items = [], { neighborhood = '', band = '' } = {}) {
  return items.filter((item) => (!neighborhood || item.neighborhood === neighborhood)
    && (!band || itemBandNames(item).includes(band)))
}

// Por qué aparece una hermandad en el buscador de toda la semana.
export function itemSearchMatch(item = {}, query = '') {
  if (!query) return ''
  if (normalizeSearch(item.name).includes(query) || normalizeSearch(item.parentName).includes(query)) {
    return item.scope === 'provincia' ? `Hermandad · ${municipalityOf(item).name}` : 'Hermandad'
  }
  if (item.scope === 'provincia' && normalizeSearch(item.municipality).includes(query)) return municipalityOf(item).name
  if (item.neighborhood && normalizeSearch(item.neighborhood).includes(query)) return `Barrio · ${item.neighborhood}`
  const band = itemBandNames(item).find((name) => normalizeSearch(name).includes(query))
  if (band) return band
  const street = itemStreets(item).find((point) => normalizeSearch(point).includes(query))
  if (street) return `Pasa por ${street}${item.departure ? ` · sale a las ${item.departure}` : ''}`
  return ''
}

// ─── Carga ligera para el navegador ─────────────────────────────────────────

// Solo la jornada de la página viaja completa (cortejo, fotos, recorrido); del
// resto de la semana basta lo que usan el buscador y «Mi programa».
// Campos vacíos fuera: el navegador los trata igual que ausentes.
function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== '' && value !== null && value !== undefined && !(Array.isArray(value) && !value.length)))
}

export function slimProgrammeItem(item = {}) {
  const province = item.scope === 'provincia'
  return compact({
    key: item.key,
    slug: item.slug,
    name: item.name,
    parentName: item.parentName,
    crestPath: item.crestPath,
    color: item.color,
    departure: item.departure,
    arrival: item.arrival,
    timesSource: item.timesSource,
    year: item.year || REFERENCE_YEAR,
    scope: province ? 'provincia' : '',
    municipality: province ? item.municipality : '',
    municipalitySlug: province ? item.municipalitySlug : '',
    neighborhood: item.neighborhood,
    uncertainDay: item.uncertainDay ? true : '',
    bandNames: itemBandNames(item),
    // Las calles de la provincia se buscan en su jornada; del resto de la
    // semana viajan solo las de la capital (el peso de la página manda).
    streets: province ? [] : itemStreets(item),
  })
}

export function clientProgrammeDays(days = [], activeDayId = '') {
  return days.map((day) => {
    const full = day.id === activeDayId
    const items = day.items || []
    const provinceItems = day.provinceItems || []
    return {
      ...day,
      slim: !full,
      items: full ? items.map((item) => ({ ...item, bandNames: itemBandNames(item), streets: itemStreets(item) })) : items.map(slimProgrammeItem),
      provinceItems: full ? provinceItems.map((item) => ({ ...item, bandNames: itemBandNames(item), streets: itemStreets(item) })) : provinceItems.map(slimProgrammeItem),
    }
  })
}

// ─── Compartir ──────────────────────────────────────────────────────────────

export function municipalityQuery(municipality = '') {
  return municipality && municipality !== CAPITAL_MUNICIPALITY.slug ? `?municipio=${encodeURIComponent(municipality)}` : ''
}

export function dayShareUrl(dayId = '', municipality = '', origin = SITE_ORIGIN) {
  return `${origin}${dayPath(dayId)}${municipalityQuery(municipality)}`
}

export function itemShareUrl(dayId = '', item = {}, origin = SITE_ORIGIN) {
  const municipality = item.scope === 'provincia' ? municipalityOf(item).slug : ''
  return `${origin}${dayPath(dayId)}${municipalityQuery(municipality)}#${dayId}--${item.key}`
}

export function itemShareText(day = {}, item = {}) {
  const where = item.scope === 'provincia' ? ` (${municipalityOf(item).name})` : ''
  const status = timesStatus(item)
  const time = item.departure
    ? `, salida a las ${item.departure}${status.tone === 'oficial' ? '' : ` (referencia ${REFERENCE_YEAR})`}`
    : ''
  return `${item.name}${where} · ${day.name} ${PROGRAMME_YEAR}${time}`
}

export function dayShareText(day = {}, municipalityName = '') {
  const where = municipalityName && municipalityName !== CAPITAL_MUNICIPALITY.name ? ` en ${municipalityName}` : ''
  return `${day.name} ${PROGRAMME_YEAR}${where} · Programa de mano de Hilo Cofrade`
}

// Enlace directo a WhatsApp con el texto y la URL (funciona sin JavaScript).
export function whatsAppUrl(text = '', url = '') {
  return `https://wa.me/?text=${encodeURIComponent([text, url].filter(Boolean).join('\n'))}`
}

export function programmeHubUrl(origin = SITE_ORIGIN) {
  return `${origin}${PROGRAMME_PATH}`
}

// ─── Túnicas de los nazarenos ───────────────────────────────────────────────

// Fila de brotherhood_habits → hábito como en la ficha (mismos campos y orden).
export function habitFromRow(row = {}) {
  return {
    id: row.id,
    nombre: row.name || '',
    tunica: row.tunic_description || '',
    antifaz: row.hood_description || '',
    cordon: row.cord_description || '',
    botonadura: row.buttons_description || '',
    escudo: row.shield_description || '',
    calzado: row.footwear_description || '',
    guantes: row.gloves_color === 'Blanco' ? 'Blancos' : row.gloves_color === 'Negro' ? 'Negros' : '',
    imagenPath: row.image_path || '',
    imagenAlt: row.image_alt || '',
  }
}

// Una prenda en pocas palabras para la calle: sin el punto final, hasta el
// primer «;» y, si sigue larga, hasta la primera coma.
function shortPiece(value = '', max = 44) {
  let text = String(value || '').trim().replace(/[.\s]+$/, '')
  text = text.split(';')[0].trim()
  if (text.length > max && text.includes(',')) text = text.split(',')[0].trim()
  return text
}

function lowerFirstLetter(value = '') {
  return value ? `${value.charAt(0).toLowerCase()}${value.slice(1)}` : ''
}

function withLabel(label, value, alreadyNamed) {
  if (!value) return ''
  return alreadyNamed.test(value) ? lowerFirstLetter(value) : `${label} ${lowerFirstLetter(value)}`
}

// «Túnica blanca de cola · antifaz blanco · cíngulo de esparto»: túnica,
// antifaz y cíngulo, sin puntos ni prendas repetidas («cíngulo cíngulo»).
export function habitStreetSummary(habit = {}) {
  const tunica = shortPiece(habit.tunica)
  const named = /^t[uú]nica\b/i.test(tunica) ? tunica : `túnica ${lowerFirstLetter(tunica)}`
  // Un antifaz que repite la túnica («Túnica y antifaz negros de ruán») no añade nada.
  let antifaz = shortPiece(habit.antifaz)
  if (antifaz && (normalizeSearch(antifaz) === normalizeSearch(tunica) || /^t[uú]nica\b/i.test(antifaz))) antifaz = ''
  return [
    tunica ? `${named.charAt(0).toUpperCase()}${named.slice(1)}` : '',
    withLabel('antifaz', antifaz, /^antifaz\b/i),
    withLabel('cíngulo', shortPiece(habit.cordon), /^(c[ií]ngulo|cintur[oó]n|cord[oó]n|esparto)\b/i),
  ].filter(Boolean).join(' · ')
}

// «Cortejo del paso de palio» → «Palio»; «Hábito de nazareno con capa» → «Con capa».
// «Hábito de nazareno» → '' (la interfaz dice «Sus nazarenos»); «De manigüetero» → «Manigüetero».
function habitName(name = '') {
  let short = (habitShortName(name) || name).trim()
    .replace(/^h[aá]bito\s+(de\s+)?/i, '')
    .replace(/^nazarenos?\s+(?=\S)/i, '')
    .replace(/^(de|del)\s+/i, '')
    .trim()
  if (/^nazarenos?$/i.test(short)) short = ''
  return short ? `${short.charAt(0).toUpperCase()}${short.slice(1)}` : ''
}

function programmeHabit(habit, slug) {
  return {
    id: habit.id,
    name: habitName(habit.nombre),
    summary: habitStreetSummary(habit),
    imagenPath: habit.imagenPath || '',
    imagenAlt: habit.imagenAlt || `Túnica de nazareno: ${habit.nombre}`,
    // El cromo de esa túnica en la ficha de la Hermandad.
    href: `/hermandades/${slug}#tunica-${habit.id}`,
  }
}

// Túnicas de una cofradía del programa, con la misma regla que la ficha:
// - Un solo tramo de nazarenos: va arriba, junto al escudo (`habits`).
// - Varios: cada uno delante de su paso en el cortejo (`before`, por paso),
//   sin repetirlo arriba.
// `fullSteps`: todos los pasos de la Hermandad ({ key, type, name }), para
// colocar cada túnica aunque esta cofradía lleve solo una parte (la Borriquita
// del Amor). `stepKeys`: los pasos de esta cofradía; vacío = sin cortejo.
export function programmeHabits({ rows = [], slug = '', fullSteps = [], stepKeys = [] } = {}) {
  const habits = documentedHabits(rows.map((row) => (row.nombre !== undefined ? row : habitFromRow(row))))
  if (!habits.length) return { habits: [], before: {} }
  const steps = fullSteps.map((step) => ({ id: step.key, tipo: step.type || '', nombre: step.name || '' }))
  if (!steps.length || !stepKeys.length) return { habits: habits.map((habit) => programmeHabit(habit, slug)), before: {} }

  const placement = habitsBeforeSteps(habits, steps)
  const own = new Set(stepKeys)
  const kept = Object.entries(placement).filter(([key]) => own.has(key))
  const count = kept.reduce((total, [, list]) => total + list.length, 0)
  if (count === 0) return { habits: habits.length === 1 ? [programmeHabit(habits[0], slug)] : [], before: {} }
  // Todas delante del mismo paso (variantes «con capa / sin capa», o tramos que
  // no casan con un paso): no son tramos del cortejo, van juntas arriba.
  if (kept.length === 1) return { habits: kept[0][1].map((habit) => programmeHabit(habit, slug)), before: {} }
  return {
    habits: [],
    before: Object.fromEntries(kept.map(([key, list]) => [key, list.map((habit) => programmeHabit(habit, slug))])),
  }
}
