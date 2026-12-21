import { dateTimeFormat } from './intl-format.js'
// Igualás y ensayos, fase C (#igualas-fase-c): calendario de dos semanas,
// meses con «ver más» y nombres cortos de Paso. Módulo puro (node --test).

export const CREW_MONTH_PREVIEW = 6
const CALENDAR_DAYS = 14

function addDays(key, amount) {
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function madridDateKey(now = new Date()) {
  return dateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

// Dos semanas desde el lunes de esta semana, con las convocatorias de cada día
// (sin las suspendidas).
export function crewTwoWeekCalendar(events = [], today = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return []
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7
  const start = addDays(today, -weekday)
  const counts = new Map()
  for (const event of Array.isArray(events) ? events : []) {
    if (!event?.date || ['cancelled', 'suspended'].includes(event.eventStatus)) continue
    counts.set(event.date, (counts.get(event.date) || 0) + 1)
  }
  return Array.from({ length: CALENDAR_DAYS }, (_, index) => {
    const date = addDays(start, index)
    const isPast = date < today
    return { date, day: Number(date.slice(8, 10)), count: isPast ? 0 : counts.get(date) || 0, isToday: date === today, isPast }
  })
}

// «Paso de palio de María Santísima de la Paz» → «Palio». La Hermandad ya va en
// la tarjeta; si el nombre no dice de qué Paso se trata, se deja entero.
export function shortCrewStepName(name = '') {
  const text = String(name || '').trim()
  if (/palio/i.test(text)) return 'Palio'
  if (/misterio/i.test(text)) return 'Misterio'
  if (/cruz de gu[ií]a/i.test(text)) return 'Cruz de guía'
  if (/^(?:paso|andas)\b/i.test(text)) {
    if (/(nuestra se[ñn]ora|mar[ií]a sant[ií]sima|santa mar[ií]a|virgen|divina pastora|inmaculada)/i.test(text)) return 'Paso de Virgen'
    if (/(cristo|crucificado|nazareno|se[ñn]or(?![a-zñ])|jes[uú]s)/i.test(text)) return 'Paso de Cristo'
  }
  return text
}

// Cada mes enseña las primeras convocatorias y un «ver más»; con filtros, o si
// el mes está abierto, todas. totals (Map mes → total) sirve cuando la página
// solo trae la primera parte de cada mes (HC-MOBILE-AGENDA-01): el «ver más»
// cuenta las que faltan aunque aún no hayan llegado al navegador.
export function previewMonthGroups(groups = [], { expanded = new Set(), showAll = false, limit = CREW_MONTH_PREVIEW, totals = null } = {}) {
  return groups.map((group) => {
    const total = totals?.get(group.key) ?? group.items.length
    const open = showAll || expanded.has(group.key) || total <= limit + 1
    const shown = open ? group.items : group.items.slice(0, limit)
    return { ...group, total, shown, hidden: Math.max(0, total - shown.length) }
  })
}

// Meses en orden de calendario (antes el desplegable los ordenaba por nombre:
// abril, diciembre, enero…). descending para el histórico.
export function sortMonthOptions(options = [], { descending = false } = {}) {
  return [...options].sort((a, b) => (descending ? -1 : 1) * String(a.value).localeCompare(String(b.value)))
}

export function groupCrewByMonth(items = []) {
  const groups = []
  const byKey = new Map()
  for (const item of items) {
    if (!byKey.has(item.monthKey)) {
      const group = { key: item.monthKey, label: item.monthLabel, items: [] }
      byKey.set(item.monthKey, group)
      groups.push(group)
    }
    byKey.get(item.monthKey).items.push(item)
  }
  return groups
}

// Filtros rápidos (HC-MOBILE-AGENDA-01): tipo de cita y ventana de fechas.
export const CREW_QUICK_TYPES = [['all', 'Todas'], ['iguala', 'Igualás'], ['ensayo', 'Ensayos'], ['otras', 'Otras citas']]
export const CREW_WHEN_OPTIONS = [['all', 'Todas'], ['semana', 'Próximos 7 días'], ['mes', 'Próximos 30 días']]
const QUICK_TYPE_VALUES = new Set(CREW_QUICK_TYPES.map(([value]) => value))
const WHEN_VALUES = new Set(CREW_WHEN_OPTIONS.map(([value]) => value))

export function crewQuickTypeMatches(eventType = '', quickType = 'all') {
  if (quickType === 'all') return true
  if (quickType === 'otras') return eventType !== 'iguala' && eventType !== 'ensayo'
  return eventType === quickType
}

export function crewWhenMatches(date = '', when = 'all', today = '') {
  if (when === 'all' || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return true
  const last = addDays(today, when === 'semana' ? 6 : 29)
  return Boolean(date) && date >= today && date <= last
}

export function slugCrewPlace(label = '') {
  return String(label).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

// Estado de los filtros rápidos en la URL (?tipo, ?cuando, ?localidad, ?dia,
// ?fase=historico): Atrás, la recarga y un enlace compartido los conservan.
export function crewFiltersFromSearch(search = '') {
  const params = new URLSearchParams(search)
  const tipo = params.get('tipo') || 'all'
  const cuando = params.get('cuando') || 'all'
  const dia = params.get('dia') || ''
  return {
    quickType: QUICK_TYPE_VALUES.has(tipo) ? tipo : 'all',
    when: WHEN_VALUES.has(cuando) ? cuando : 'all',
    place: slugCrewPlace(params.get('localidad') || ''),
    day: /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : '',
    phase: params.get('fase') === 'historico' ? 'archive' : 'upcoming',
  }
}

export function crewFiltersToSearch(current = '', { quickType = 'all', when = 'all', place = '', day = '', phase = 'upcoming' } = {}) {
  const params = new URLSearchParams(current)
  for (const key of ['tipo', 'cuando', 'localidad', 'dia', 'fase']) params.delete(key)
  if (quickType !== 'all') params.set('tipo', quickType)
  if (when !== 'all') params.set('cuando', when)
  if (place) params.set('localidad', place)
  if (day) params.set('dia', day)
  if (phase === 'archive') params.set('fase', 'historico')
  const text = params.toString()
  return text ? `?${text}` : ''
}

function uniqueOptions(items, selector) {
  const byValue = new Map()
  for (const item of items) {
    for (const option of selector(item)) if (option?.value && option?.label) byValue.set(option.value, option)
  }
  return [...byValue.values()].sort((a, b) => a.label.localeCompare(b.label, 'es'))
}

// Opciones de los filtros, calculadas sobre todas las convocatorias.
export function crewFilterOptions(events = []) {
  const upcoming = events.filter((item) => item.isUpcoming)
  const archived = events.filter((item) => !item.isUpcoming)
  const month = (item) => [{ value: item.monthKey, label: item.monthLabel }]
  return {
    upcomingMonths: sortMonthOptions(uniqueOptions(upcoming, month)),
    archiveMonths: sortMonthOptions(uniqueOptions(archived, month), { descending: true }),
    brotherhoods: uniqueOptions(events, (item) => [{ value: item.brotherhoodId, label: item.brotherhoodName }]),
    steps: uniqueOptions(events, (item) => (item.steps || []).map((entry) => ({ value: entry.id, label: entry.name }))),
    agents: uniqueOptions(events, (item) => (item.agents || []).map((entry) => ({ value: entry.id, label: entry.name }))),
    municipalities: uniqueOptions(events, (item) => [{ value: item.municipalityId, label: item.municipality }]),
  }
}

// Carga progresiva (HC-MOBILE-AGENDA-01): la página trae solo lo que se ve al
// abrirla (la destacada y la primera parte de cada mes) y un resumen con los
// totales, el calendario y las opciones de los filtros. El resto llega del
// servidor en cuanto el usuario filtra, abre un mes o pasa al histórico.
export function crewDirectoryInitialView(events = [], { today = '', limit = CREW_MONTH_PREVIEW } = {}) {
  const list = Array.isArray(events) ? events : []
  const upcoming = list.filter((item) => item.isUpcoming)
  const featured = upcoming[0] || null
  const listed = featured ? upcoming.filter((item) => item.id !== featured.id) : upcoming
  const groups = groupCrewByMonth(listed)
  const initial = [
    ...(featured ? [featured] : []),
    ...groups.flatMap((group) => (group.items.length <= limit + 1 ? group.items : group.items.slice(0, limit))),
  ]
  return {
    events: initial,
    summary: {
      total: list.length,
      upcomingCount: upcoming.length,
      archivedCount: list.length - upcoming.length,
      monthTotals: Object.fromEntries(groups.map((group) => [group.key, group.items.length])),
      calendarDays: crewTwoWeekCalendar(upcoming, today),
      options: crewFilterOptions(list),
      complete: initial.length === list.length,
    },
  }
}
