// Horario de visita de un templo (HC-TEMPLOS-01).
//
// Un único horario por templo, guardado en `places.opening_hours` (jsonb) junto
// al texto original `places.opening_hours_text`, que nunca se borra. Este módulo
// no depende de React ni de Supabase: valida el JSON del Panel y calcula, para
// una fecha de Madrid, las franjas de hoy y el estado «Abierto/Cerrado ahora».
//
// Regla de honestidad: «Hoy» y «Ahora» solo se calculan con horario estructurado,
// fecha de comprobación reciente, temporada vigente y calendario de festivos
// cargado para ese año. En cualquier otro caso se muestra el horario semanal o el
// texto publicado, sin afirmar si el templo está abierto.

export const OPENING_HOURS_VERSION = 1
export const TEMPLE_TIME_ZONE = 'Europe/Madrid'
export const STALE_AFTER_DAYS = 180

export const HOUR_KINDS = ['visit', 'mass', 'cult', 'museum', 'office']
export const HOUR_KIND_LABELS = {
  visit: 'Visita',
  mass: 'Misas',
  cult: 'Cultos',
  museum: 'Museo',
  office: 'Despacho',
}
// Franjas con hora de cierre obligatoria. Las misas y cultos pueden ser solo hora de inicio.
const RANGE_KINDS = new Set(['visit', 'museum', 'office'])

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'hol']
export const WEEK_DAY_KEYS = DAY_KEYS.slice(0, 7)
export const DAY_LABELS = {
  mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo', hol: 'Festivos',
}
const DAY_PLURALS = {
  mon: 'lunes', tue: 'martes', wed: 'miércoles', thu: 'jueves', fri: 'viernes', sat: 'sábados', sun: 'domingos', hol: 'festivos',
}
export const DAY_SHORT = { mon: 'L', tue: 'M', wed: 'X', thu: 'J', fri: 'V', sat: 'S', sun: 'D', hol: 'F' }

export const EXCEPTION_KINDS = ['closed', 'hours', 'cult']
export const EXCEPTION_LABELS = {
  closed: 'Cerrado',
  hours: 'Horario especial',
  cult: 'Culto extraordinario',
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
const MONTH_DAY_PATTERN = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_SLOTS = 160
const MAX_EXCEPTIONS = 60
const MAX_SEASONS = 6

function text(value, max = 240) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

export function timeToMinutes(value) {
  const match = TIME_PATTERN.exec(String(value || ''))
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function validIsoDate(value) {
  if (!ISO_DATE_PATTERN.test(String(value || ''))) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validMonthDay(value) {
  if (!MONTH_DAY_PATTERN.test(String(value || ''))) return false
  return validIsoDate(`2024-${value}`) // 2024 es bisiesto: admite 02-29
}

function slug(value) {
  return String(value || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    .slice(0, 40)
}

function normalizeSlot(raw, { seasonIds, errors, where, allowedKinds = HOUR_KINDS, requireDays = true }) {
  const kind = String(raw?.kind || '')
  if (!allowedKinds.includes(kind)) { errors.push(`${where}: tipo de horario no válido.`); return null }
  const start = String(raw?.start || '')
  const end = raw?.end ? String(raw.end) : ''
  const startMinutes = timeToMinutes(start)
  if (startMinutes === null) { errors.push(`${where}: la hora de inicio debe tener el formato HH:MM.`); return null }
  if (end) {
    const endMinutes = timeToMinutes(end)
    if (endMinutes === null) { errors.push(`${where}: la hora de cierre debe tener el formato HH:MM.`); return null }
    if (endMinutes <= startMinutes) { errors.push(`${where}: el cierre (${end}) debe ser posterior a la apertura (${start}).`); return null }
  } else if (RANGE_KINDS.has(kind)) {
    errors.push(`${where}: indica la hora de cierre de la franja de ${HOUR_KIND_LABELS[kind].toLowerCase()}.`)
    return null
  }
  const slot = { kind, start, ...(end ? { end } : {}) }
  if (requireDays) {
    const days = DAY_KEYS.filter((day) => (raw?.days || []).includes(day))
    if (!days.length) { errors.push(`${where}: marca al menos un día.`); return null }
    slot.days = days
    const season = raw?.season ? String(raw.season) : ''
    if (season && !seasonIds.has(season)) { errors.push(`${where}: la temporada «${season}» no existe.`); return null }
    if (season) slot.season = season
  }
  const note = text(raw?.note, 160)
  if (note) slot.note = note
  return slot
}

/**
 * Valida y normaliza el horario estructurado de un templo.
 * Devuelve `{ value, errors }`; `value` es `null` si no hay nada que guardar.
 */
export function normalizeOpeningHours(raw) {
  const errors = []
  if (raw === null || raw === undefined || raw === '') return { value: null, errors }
  let input = raw
  if (typeof raw === 'string') {
    try { input = JSON.parse(raw) } catch { return { value: null, errors: ['El horario no es un JSON válido.'] } }
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { value: null, errors: ['El horario debe ser un objeto.'] }
  }

  const seasons = []
  const seasonIds = new Set()
  for (const [index, season] of (Array.isArray(input.seasons) ? input.seasons : []).slice(0, MAX_SEASONS).entries()) {
    const label = text(season?.label, 60)
    const id = slug(season?.id || label)
    const where = `Temporada ${index + 1}`
    if (!label || !id) { errors.push(`${where}: falta el nombre.`); continue }
    if (seasonIds.has(id)) { errors.push(`${where}: el nombre «${label}» está repetido.`); continue }
    if (!validMonthDay(season?.from) || !validMonthDay(season?.to)) {
      errors.push(`${where}: las fechas de inicio y fin deben tener el formato MM-DD.`)
      continue
    }
    seasons.push({ id, label, from: season.from, to: season.to })
    seasonIds.add(id)
  }

  const slots = []
  const perKind = new Map()
  for (const slot of (Array.isArray(input.slots) ? input.slots : []).slice(0, MAX_SLOTS)) {
    const position = (perKind.get(slot?.kind) || 0) + 1
    perKind.set(slot?.kind, position)
    const where = `${HOUR_KIND_LABELS[slot?.kind] || 'Horario'} · franja ${position}`
    const normalized = normalizeSlot(slot, { seasonIds, errors, where })
    if (normalized) slots.push(normalized)
  }

  const exceptions = []
  for (const [index, exception] of (Array.isArray(input.exceptions) ? input.exceptions : []).slice(0, MAX_EXCEPTIONS).entries()) {
    const where = `Excepción ${index + 1}`
    const kind = String(exception?.kind || '')
    if (!EXCEPTION_KINDS.includes(kind)) { errors.push(`${where}: tipo no válido.`); continue }
    const from = String(exception?.from || '')
    const to = String(exception?.to || from)
    if (!validIsoDate(from) || !validIsoDate(to)) { errors.push(`${where}: fecha no válida.`); continue }
    if (to < from) { errors.push(`${where}: la fecha final es anterior a la inicial.`); continue }
    const label = text(exception?.label, 90)
    if (!label) { errors.push(`${where}: indica el motivo (p. ej. «Besamanos», «Obras»).`); continue }
    const exceptionSlots = []
    for (const [slotIndex, slot] of (Array.isArray(exception?.slots) ? exception.slots : []).slice(0, 12).entries()) {
      const normalized = normalizeSlot(slot, { seasonIds, errors, where: `${where}, franja ${slotIndex + 1}`, requireDays: false })
      if (normalized) exceptionSlots.push(normalized)
    }
    if (kind !== 'closed' && !exceptionSlots.length) {
      errors.push(`${where}: añade al menos una franja horaria.`)
      continue
    }
    const appliesTo = kind === 'closed'
      ? HOUR_KINDS.filter((item) => (exception?.appliesTo || ['visit', 'museum']).includes(item))
      : []
    if (kind === 'closed' && !appliesTo.length) { errors.push(`${where}: indica qué queda cerrado.`); continue }
    const note = text(exception?.note, 200)
    exceptions.push({
      kind, from, to, label,
      ...(appliesTo.length ? { appliesTo } : {}),
      ...(exceptionSlots.length ? { slots: exceptionSlots } : {}),
      ...(note ? { note } : {}),
    })
  }

  const validFrom = input.validFrom ? String(input.validFrom) : ''
  const validTo = input.validTo ? String(input.validTo) : ''
  if (validFrom && !validIsoDate(validFrom)) errors.push('La vigencia «desde» no es una fecha válida.')
  if (validTo && !validIsoDate(validTo)) errors.push('La vigencia «hasta» no es una fecha válida.')
  if (validFrom && validTo && validTo < validFrom) errors.push('La vigencia termina antes de empezar.')

  const sourceLabel = text(input.source?.label, 140)
  const sourceUrl = text(input.source?.url, 500)
  if (sourceUrl && !/^https?:\/\/[^\s]+$/i.test(sourceUrl)) errors.push('La URL de la fuente debe empezar por http:// o https://.')
  if (sourceUrl && !sourceLabel) errors.push('Indica el nombre de la fuente (p. ej. «Web oficial de la Hermandad»).')

  const notes = text(input.notes, 400)

  const kindOrder = new Map(HOUR_KINDS.map((kind, index) => [kind, index]))
  slots.sort((a, b) => (
    kindOrder.get(a.kind) - kindOrder.get(b.kind)
    || String(a.season || '').localeCompare(String(b.season || ''))
    || DAY_KEYS.indexOf(a.days[0]) - DAY_KEYS.indexOf(b.days[0])
    || timeToMinutes(a.start) - timeToMinutes(b.start)
  ))
  exceptions.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to))

  if (!slots.length && !exceptions.length && !sourceLabel && !notes) return { value: null, errors }

  const value = {
    version: OPENING_HOURS_VERSION,
    ...(validFrom ? { validFrom } : {}),
    ...(validTo ? { validTo } : {}),
    seasons,
    slots,
    exceptions,
    ...(sourceLabel ? { source: { label: sourceLabel, ...(sourceUrl ? { url: sourceUrl } : {}) } } : {}),
    ...(notes ? { notes } : {}),
  }
  return { value, errors }
}

/** Lee el JSON publicado sin lanzar: lo que no valida se descarta. */
export function readOpeningHours(raw) {
  if (!raw) return null
  const { value, errors } = normalizeOpeningHours(raw)
  return errors.length ? null : value
}

const MADRID_FORMAT = new Intl.DateTimeFormat('en-GB', {
  timeZone: TEMPLE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
})
const WEEKDAY_FROM_EN = { Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat', Sun: 'sun' }

/** Fecha, día de la semana y minuto del día en Madrid. */
export function madridParts(date = new Date()) {
  const parts = Object.fromEntries(MADRID_FORMAT.formatToParts(new Date(date)).map((part) => [part.type, part.value]))
  const hour = Number(parts.hour) % 24
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    year: Number(parts.year),
    weekday: WEEKDAY_FROM_EN[parts.weekday],
    minutes: hour * 60 + Number(parts.minute),
  }
}

export function weekdayOfIsoDate(isoDate) {
  const index = new Date(`${isoDate}T12:00:00Z`).getUTCDay() // 0 = domingo
  return WEEK_DAY_KEYS[(index + 6) % 7]
}

function seasonIncludes(season, monthDay) {
  if (season.from <= season.to) return monthDay >= season.from && monthDay <= season.to
  return monthDay >= season.from || monthDay <= season.to // cruza el año (oct–may)
}

export function activeSeasonIds(hours, isoDate) {
  const monthDay = isoDate.slice(5)
  return new Set((hours?.seasons || []).filter((season) => seasonIncludes(season, monthDay)).map((season) => season.id))
}

/**
 * Calendario de festivos ya cargado para el municipio del templo.
 * `holidays`: { items: [{ date, name }], regionalYears: [2026], localYears: [2026] }
 */
export function holidayInfo(holidays, isoDate) {
  const year = Number(isoDate.slice(0, 4))
  const match = (holidays?.items || []).find((item) => item.date === isoDate) || null
  const known = Boolean(match)
    || (Boolean(holidays?.regionalYears?.includes(year)) && Boolean(holidays?.localYears?.includes(year)))
  return { isHoliday: Boolean(match), name: match?.name || '', known }
}

export function verificationState(verifiedAt, isoDate) {
  if (!verifiedAt || !validIsoDate(String(verifiedAt).slice(0, 10))) return { date: '', ageDays: null, stale: true, valid: false }
  const date = String(verifiedAt).slice(0, 10)
  const ageDays = Math.floor((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000)
  return { date, ageDays, stale: ageDays > STALE_AFTER_DAYS, valid: ageDays >= 0 }
}

function emptyKinds() {
  return Object.fromEntries(HOUR_KINDS.map((kind) => [kind, []]))
}

function byStart(a, b) {
  return timeToMinutes(a.start) - timeToMinutes(b.start)
}

/**
 * Franjas que aplican en una fecha concreta.
 * Festivos: si el templo publica franjas para festivos se usan; si no, se usan las del
 * día de la semana y se marca `holidayFallback` para no afirmar nada sobre esa franja.
 */
export function dayPlan(hours, { isoDate, weekday = weekdayOfIsoDate(isoDate), holiday = { isHoliday: false } } = {}) {
  const plan = { isoDate, weekday, status: 'ok', kinds: emptyKinds(), exceptions: [], holidayFallback: [], closedKinds: [] }
  if (!hours) { plan.status = 'empty'; return plan }
  if ((hours.validFrom && isoDate < hours.validFrom) || (hours.validTo && isoDate > hours.validTo)) {
    plan.status = 'outside_validity'
    return plan
  }

  const seasonIds = activeSeasonIds(hours, isoDate)
  const applicable = (hours.slots || []).filter((slot) => !slot.season || seasonIds.has(slot.season))
  if ((hours.slots || []).length && !applicable.length) {
    plan.status = 'no_season'
    return plan
  }

  for (const kind of HOUR_KINDS) {
    const ofKind = applicable.filter((slot) => slot.kind === kind)
    if (!ofKind.length) continue
    let chosen = ofKind.filter((slot) => slot.days.includes(weekday))
    if (holiday.isHoliday) {
      const holidaySlots = ofKind.filter((slot) => slot.days.includes('hol'))
      if (holidaySlots.length) chosen = holidaySlots
      else plan.holidayFallback.push(kind)
    }
    plan.kinds[kind] = chosen.map(({ start, end, note }) => ({ start, ...(end ? { end } : {}), ...(note ? { note } : {}) })).sort(byStart)
  }

  for (const exception of hours.exceptions || []) {
    if (isoDate < exception.from || isoDate > exception.to) continue
    plan.exceptions.push(exception)
    if (exception.kind === 'closed') {
      for (const kind of exception.appliesTo || []) {
        plan.kinds[kind] = []
        if (!plan.closedKinds.includes(kind)) plan.closedKinds.push(kind)
      }
    } else if (exception.kind === 'hours') {
      const replaced = new Set(exception.slots.map((slot) => slot.kind))
      for (const kind of replaced) {
        plan.kinds[kind] = exception.slots.filter((slot) => slot.kind === kind)
          .map(({ start, end, note }) => ({ start, ...(end ? { end } : {}), ...(note ? { note } : {}), exception: exception.label })).sort(byStart)
        plan.holidayFallback = plan.holidayFallback.filter((item) => item !== kind)
      }
    } else if (exception.kind === 'cult') {
      for (const slot of exception.slots) {
        plan.kinds[slot.kind] = [...plan.kinds[slot.kind], { start: slot.start, ...(slot.end ? { end: slot.end } : {}), ...(slot.note ? { note: slot.note } : {}), exception: exception.label }].sort(byStart)
      }
    }
  }
  return plan
}

/**
 * ¿Se puede afirmar algo sobre hoy? Solo con datos estructurados, comprobación reciente,
 * vigencia/temporada correcta y calendario de festivos conocido.
 */
export function todayReliability(hours, { verifiedAt, isoDate, holiday }) {
  if (!hours?.slots?.length) return { reliable: false, reason: 'unstructured' }
  const verification = verificationState(verifiedAt, isoDate)
  if (!verification.valid) return { reliable: false, reason: 'unverified' }
  if (verification.stale) return { reliable: false, reason: 'stale' }
  if (!holiday?.known) return { reliable: false, reason: 'holidays_unknown' }
  const plan = dayPlan(hours, { isoDate, holiday })
  if (plan.status !== 'ok') return { reliable: false, reason: plan.status }
  return { reliable: true, reason: 'ok', plan }
}

/** Estado de una franja (visita por defecto) en el minuto indicado. */
export function openStatus(plan, minutes, kind = 'visit') {
  if (!plan || plan.status !== 'ok' || plan.holidayFallback.includes(kind)) return null
  const slots = plan.kinds[kind] || []
  if (!slots.length) {
    const hasPublishedKind = plan.closedKinds.includes(kind)
    return hasPublishedKind ? { state: 'closed_today' } : { state: 'no_slots' }
  }
  for (const slot of slots) {
    const start = timeToMinutes(slot.start)
    const end = slot.end ? timeToMinutes(slot.end) : null
    if (end === null) continue
    if (minutes >= start && minutes < end) return { state: 'open', until: slot.end, closingSoon: end - minutes <= 30 }
  }
  const next = slots.find((slot) => timeToMinutes(slot.start) > minutes)
  if (next) return { state: 'closed', next: next.start }
  return { state: 'closed_rest_of_day' }
}

/** Próxima misa de hoy a partir del minuto indicado. */
export function nextStartToday(plan, minutes, kind = 'mass') {
  if (!plan || plan.status !== 'ok' || plan.holidayFallback.includes(kind)) return null
  return (plan.kinds[kind] || []).find((slot) => timeToMinutes(slot.start) >= minutes) || null
}

export function formatSlot(slot) {
  return slot.end ? `${slot.start}–${slot.end}` : slot.start
}

function joinList(items) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`
}

/** «Lunes a jueves», «Lunes, miércoles y viernes», «Domingos y festivos». */
export function formatDays(days) {
  const week = WEEK_DAY_KEYS.filter((day) => days.includes(day))
  if (week.length === 7) return 'Todos los días'
  const tokens = []
  let run = []
  const flush = () => {
    if (run.length >= 3) tokens.push(`${DAY_LABELS[run[0]].toLowerCase()} a ${DAY_LABELS[run.at(-1)].toLowerCase()}`)
    else tokens.push(...run.map((day) => DAY_PLURALS[day]))
    run = []
  }
  for (const day of week) {
    if (run.length && WEEK_DAY_KEYS.indexOf(day) !== WEEK_DAY_KEYS.indexOf(run.at(-1)) + 1) flush()
    run.push(day)
  }
  flush()
  if (days.includes('hol')) tokens.push(DAY_PLURALS.hol)
  const label = joinList(tokens)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/**
 * Tabla semanal de un tipo de horario para una temporada (o sin temporada).
 * Agrupa los días con las mismas franjas. Para la visita, los días de la semana
 * sin franja se muestran como «Cerrado» solo si el templo publica alguna franja.
 */
export function weeklyRows(hours, kind, seasonId = null) {
  const slots = (hours?.slots || []).filter((slot) => slot.kind === kind && (slot.season || null) === seasonId)
  if (!slots.length) return []
  const byDay = new Map(DAY_KEYS.map((day) => [day, slots.filter((slot) => slot.days.includes(day)).sort(byStart)]))
  const signature = (list) => list.map((slot) => `${formatSlot(slot)}|${slot.note || ''}`).join(';')
  const groups = []
  for (const day of DAY_KEYS) {
    const list = byDay.get(day)
    if (day === 'hol' && !list.length) continue
    if (!list.length && kind !== 'visit') continue
    const key = signature(list)
    const group = groups.find((item) => item.key === key)
    if (group) group.days.push(day)
    else groups.push({ key, days: [day], slots: list })
  }
  return groups.map((group) => ({
    days: group.days,
    label: formatDays(group.days),
    closed: !group.slots.length,
    slots: group.slots.map(({ start, end, note }) => ({ start, ...(end ? { end } : {}), ...(note ? { note } : {}) })),
  }))
}

/** Temporadas para mostrar, con la vigente marcada. Sin temporadas: una sola «Todo el año». */
export function displaySeasons(hours, isoDate) {
  const active = isoDate ? activeSeasonIds(hours, isoDate) : new Set()
  const hasGeneral = (hours?.slots || []).some((slot) => !slot.season)
  const seasons = (hours?.seasons || [])
    .filter((season) => (hours.slots || []).some((slot) => slot.season === season.id))
    .map((season) => ({ ...season, active: active.has(season.id) }))
  return [
    ...(hasGeneral ? [{ id: null, label: seasons.length ? 'Todo el año' : '', active: true }] : []),
    ...seasons.sort((a, b) => Number(b.active) - Number(a.active)),
  ]
}

export function upcomingExceptions(hours, isoDate, limit = 6) {
  return (hours?.exceptions || []).filter((exception) => exception.to >= isoDate).slice(0, limit)
}

export function kindsWithSlots(hours) {
  return HOUR_KINDS.filter((kind) => (hours?.slots || []).some((slot) => slot.kind === kind))
}

const SPANISH_DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const SPANISH_SHORT_DATE = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const SPANISH_WEEKDAY_DATE = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

export function formatIsoDate(isoDate, style = 'long') {
  if (!validIsoDate(isoDate)) return ''
  const date = new Date(`${isoDate}T00:00:00Z`)
  if (style === 'short') return SPANISH_SHORT_DATE.format(date).replace('.', '')
  if (style === 'weekday') return SPANISH_WEEKDAY_DATE.format(date)
  return SPANISH_DATE.format(date)
}

export function formatMonthDay(monthDay) {
  return validMonthDay(monthDay) ? formatIsoDate(`2024-${monthDay}`, 'short') : ''
}

export function formatExceptionDates(exception) {
  if (exception.from === exception.to) return formatIsoDate(exception.from, 'short')
  return `${formatIsoDate(exception.from, 'short')} – ${formatIsoDate(exception.to, 'short')}`
}

const SCHEMA_DAYS = {
  mon: 'https://schema.org/Monday', tue: 'https://schema.org/Tuesday', wed: 'https://schema.org/Wednesday',
  thu: 'https://schema.org/Thursday', fri: 'https://schema.org/Friday', sat: 'https://schema.org/Saturday',
  sun: 'https://schema.org/Sunday', hol: 'https://schema.org/PublicHolidays',
}

function seasonWindow(season, isoDate) {
  const year = Number(isoDate.slice(0, 4))
  const monthDay = isoDate.slice(5)
  if (season.from <= season.to) return { validFrom: `${year}-${season.from}`, validThrough: `${year}-${season.to}` }
  if (monthDay >= season.from) return { validFrom: `${year}-${season.from}`, validThrough: `${year + 1}-${season.to}` }
  return { validFrom: `${year - 1}-${season.from}`, validThrough: `${year}-${season.to}` }
}

/**
 * `openingHoursSpecification` de schema.org para la visita: solo con horario
 * estructurado y comprobado hace menos de 180 días. Las temporadas no vigentes no se publican.
 */
export function openingHoursSpecification(hours, { verifiedAt, isoDate }) {
  if (!hours?.slots?.length) return []
  const verification = verificationState(verifiedAt, isoDate)
  if (!verification.valid || verification.stale) return []
  if ((hours.validFrom && isoDate < hours.validFrom) || (hours.validTo && isoDate > hours.validTo)) return []
  const active = activeSeasonIds(hours, isoDate)
  const seasonById = new Map((hours.seasons || []).map((season) => [season.id, season]))
  return hours.slots
    .filter((slot) => slot.kind === 'visit' && slot.end && (!slot.season || active.has(slot.season)))
    .map((slot) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: slot.days.map((day) => SCHEMA_DAYS[day]),
      opens: slot.start,
      closes: slot.end,
      ...(slot.season ? seasonWindow(seasonById.get(slot.season), isoDate) : {}),
      ...(!slot.season && hours.validFrom ? { validFrom: hours.validFrom } : {}),
      ...(!slot.season && hours.validTo ? { validThrough: hours.validTo } : {}),
    }))
}

/** Datos de festivos que la ficha pasa al cliente (año en curso y siguiente). */
export function buildHolidayPayload(rows, { municipalityId }) {
  const items = []
  const regionalYears = new Set()
  const localYears = new Set()
  for (const row of rows || []) {
    const date = String(row.holiday_date || '').slice(0, 10)
    if (!validIsoDate(date)) continue
    const year = Number(date.slice(0, 4))
    if (row.scope === 'local') {
      if (!municipalityId || row.municipality_id !== municipalityId) continue
      localYears.add(year)
    } else {
      regionalYears.add(year)
    }
    if (!items.some((item) => item.date === date)) items.push({ date, name: text(row.name, 80) })
  }
  items.sort((a, b) => a.date.localeCompare(b.date))
  return { items, regionalYears: [...regionalYears].sort(), localYears: [...localYears].sort() }
}

function todayStatusLine(status) {
  if (!status) return null
  if (status.state === 'open') return { tone: status.closingSoon ? 'soon' : 'open', label: 'Abierto ahora', detail: `hasta las ${status.until}` }
  if (status.state === 'closed') return { tone: 'closed', label: 'Cerrado ahora', detail: `abre a las ${status.next}` }
  if (status.state === 'closed_rest_of_day') return { tone: 'closed', label: 'Cerrado', detail: 'hoy ya no abre' }
  if (status.state === 'closed_today') return { tone: 'closed', label: 'Hoy cerrado', detail: '' }
  return null
}

/**
 * «Hoy en el templo» (línea bajo la portada): qué decir hoy, o `null` si no hay
 * nada fiable. Un culto extraordinario de hoy va por delante; si no, el estado de
 * la visita; si el templo solo publica misas, la próxima misa.
 */
export function templeTodaySummary({ hours, holidays, verifiedAt, now }) {
  const parts = madridParts(new Date(now))
  const holiday = holidayInfo(holidays, parts.isoDate)
  const reliability = todayReliability(hours, { verifiedAt, isoDate: parts.isoDate, holiday })
  if (!reliability.reliable) return null
  const { plan } = reliability

  // Un culto extraordinario de hoy (besamanos, quinario…) va por delante.
  const special = plan.exceptions.find((item) => item.kind === 'cult') || null
  const specialSlots = special ? (special.slots || []) : []
  const status = todayStatusLine(openStatus(plan, parts.minutes, 'visit'))
  const nextMass = nextStartToday(plan, parts.minutes, 'mass')

  const headline = special
    ? { tone: 'special', label: `Hoy ${special.label.charAt(0).toLowerCase()}${special.label.slice(1)}`, detail: specialSlots.map(formatSlot).join(' · ') }
    : status || (nextMass ? { tone: 'neutral', label: `Próxima misa ${nextMass.start}`, detail: '' } : null)
  if (!headline) return null

  const extras = [
    special && status ? `${status.label}${status.detail ? ` ${status.detail}` : ''}` : '',
    nextMass && headline.label !== `Próxima misa ${nextMass.start}` ? `Próxima misa ${nextMass.start}` : '',
    holiday.isHoliday ? 'Festivo' : '',
  ].filter(Boolean)
  return { headline, extras }
}
