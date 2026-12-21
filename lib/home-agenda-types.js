// Agenda de la portada por tipo de acto (portada v2, 29/11/2026): salidas,
// rosarios, besamanos y conciertos, cada uno con su forma visual. Módulo puro:
// recibe los actos de la Agenda (ya cacheada) y los colores de las hermandades;
// devuelve un modelo pequeño y serializable que se pinta en el servidor.

import { groupHomePasacalles } from './agenda-day-groups.js'
import { agendaSortTime, isAgendaItemOver } from './agenda-clock.js'
import { scheduleTimeHint } from './agenda-event-presentation.js'
import { getProcessionLiveState, lastScheduleStepTime } from './procession-live-status.js'
import { isKissingDevotionItem, kissingStopTitle, INMACULADA_ROUTE_PATH, homeInmaculadaHighlight, inmaculadaWindow } from './inmaculada-route.js'
import { agendaItemSharePath } from './share.js'
import { isExtraordinaryAct } from './agenda-priority.js'
import { dateTimeFormat } from './intl-format.js'

export const HOME_TYPES_HORIZON_DAYS = 14
export const HOME_OUTING_DAYS = 2
export const HOME_OUTING_GRID_MAX = 6
export const HOME_ROSARY_LIMIT = 8
export const HOME_KISSING_DAYS = 5
export const HOME_KISSING_ROWS = 6
export const HOME_CONCERT_LIMIT = 2

const OUTING_CATEGORIES = new Set(['processions', 'romeries'])
const WEEKDAYS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB']
const MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
const FALLBACK_COLOR = '#112339'
const HEX = /^#[0-9a-f]{6}$/i

function dateKey(value = '') {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : ''
}

export function addDays(key = '', amount = 0) {
  if (!dateKey(key)) return ''
  const date = new Date(`${key}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function dayLabel(key = '') {
  if (!dateKey(key)) return ''
  const date = new Date(`${key}T12:00:00Z`)
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
}

function minutes(value = '') {
  const match = String(value || '').match(/(?:^|\D)([01]?\d|2[0-3]):([0-5]\d)/)
  return match ? (Number(match[1]) * 60) + Number(match[2]) : null
}

function hhmm(value = '') {
  const total = minutes(value)
  if (total === null) return ''
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function madridNow(now = new Date()) {
  const parts = dateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const value = (type) => parts.find((part) => part.type === type)?.value || ''
  return { today: `${value('year')}-${value('month')}-${value('day')}`, minutes: (Number(value('hour')) * 60) + Number(value('minute')) }
}

// Texto legible sobre el color de la hermandad (mismo umbral que la paleta pública).
export function readableOn(hex = '') {
  if (!HEX.test(hex)) return '#FFFFFF'
  const [red, green, blue] = [1, 3, 5].map((position) => Number.parseInt(hex.slice(position, position + 2), 16))
  return ((red * 299) + (green * 587) + (blue * 114)) / 1000 > 155 ? '#112339' : '#FFFFFF'
}

// Color principal de la hermandad; sin colores registrados, el azul de Hilo.
// Un blanco puro no sirve de fondo: se toma el siguiente color.
export function itemColor(item = {}, colorsById = new Map()) {
  const colors = (colorsById.get(item.brotherhoodId) || []).filter((hex) => HEX.test(hex))
  const usable = colors.find((hex) => hex.toUpperCase() !== '#FFFFFF') || FALLBACK_COLOR
  return { bg: usable, fg: readableOn(usable), hasOwn: usable !== FALLBACK_COLOR }
}

function startsOn(item, today) {
  const start = dateKey(item?.date)
  return start && start > today ? start : today
}

// «Procesión de la Inmaculada · Lebrija · 2026» → «Procesión de la Inmaculada»:
// el año ya se sabe y la localidad va aparte.
export function cleanTitle(title = '', municipality = '') {
  let text = String(title || '').replace(/\s·\s\d{4}$/, '')
  if (municipality) text = text.replace(new RegExp(`\\s·\\s${municipality.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '')
  return text.trim()
}

function baseCard(item, colorsById, today) {
  const color = itemColor(item, colorsById)
  const hasPhoto = item.imagePath && (item.imageKind === 'photo' || item.imageKind === 'poster')
  return {
    id: String(item.id || ''),
    key: String(item.key || item.id),
    title: cleanTitle(item.title, item.municipality),
    // Foto del acto o de su titular (nunca el escudo, que ya va en el color).
    photo: hasPhoto ? { path: item.imagePath, alt: item.imageAlt || '', fit: item.imageKind === 'poster' ? 'contain' : 'cover' } : null,
    organizer: item.organizer || '',
    organizerHref: item.organizerHref || '',
    municipality: item.municipality || '',
    date: startsOn(item, today),
    dateLabel: dayLabel(startsOn(item, today)),
    start: hhmm(item.startTime),
    end: hhmm(item.endTime),
    timeText: item.timeText || scheduleTimeHint(item.schedule) || '',
    href: item.jointProgramme?.length ? item.href : (agendaItemSharePath(item) || item.href || '/agenda-cofrade'),
    bands: (Array.isArray(item.music) ? item.music : []).map((band) => ({ name: band.name, href: band.href || '', slug: String(band.href || '').replace(/^\/bandas\//, ''), logoPath: '', logoBackground: '' })).filter((band) => band.name).slice(0, 2),
    color,
    isExtraordinary: isExtraordinaryAct(item),
  }
}

function upcoming(items, now, today, horizon) {
  const last = addDays(today, horizon)
  return items.filter((item) => item?.isUpcoming && !item?.isCancelled
    && dateKey(item.date) && (dateKey(item.endDate) || item.date) >= today && item.date <= last
    && !isAgendaItemOver(item, now))
}

function byDayAndTime(today) {
  return (first, second) => `${startsOn(first, today)}|${isExtraordinaryAct(first) ? 0 : 1}|${agendaSortTime(first)}`
    .localeCompare(`${startsOn(second, today)}|${isExtraordinaryAct(second) ? 0 : 1}|${agendaSortTime(second)}`)
}

function dayHref(date, today) {
  if (date === today) return '/agenda-cofrade/hoy'
  if (date === addDays(today, 1)) return '/agenda-cofrade/manana'
  return '/agenda-cofrade#agenda'
}

function liveNow(item, now) {
  return getProcessionLiveState({
    date: item.date || '', endDate: item.endDate || '', startTime: item.startTime || '', endTime: item.endTime || '', lastStepTime: lastScheduleStepTime(item),
  }, now).isLive
}

// Salidas: una sola en el día → tarjeta grande; dos o más → parrilla horaria con
// la línea de «ahora» si el día es hoy. Más de HOME_OUTING_GRID_MAX, las primeras
// y «Ver el día completo».
function buildOutings(items, colorsById, today, now, clock) {
  const pool = upcoming(items.filter((item) => OUTING_CATEGORIES.has(item.category)), now, today, HOME_TYPES_HORIZON_DAYS).sort(byDayAndTime(today))
  const dates = [...new Set(pool.map((item) => startsOn(item, today)))].slice(0, HOME_OUTING_DAYS)
  return dates.map((date) => {
    const dayItems = pool.filter((item) => startsOn(item, today) === date)
    const cards = dayItems.map((item) => ({ ...baseCard(item, colorsById, today), isLive: date === today && liveNow(item, now) }))
    if (cards.length === 1) return { date, label: dayLabel(date), mode: 'card', cards, href: dayHref(date, today), total: 1, liveCount: cards[0].isLive ? 1 : 0 }
    const timed = cards.filter((card) => minutes(card.start) !== null)
    const startH = timed.length ? Math.floor(Math.min(...timed.map((card) => minutes(card.start))) / 60) : 9
    const endH = timed.length ? Math.ceil(Math.max(...timed.map((card) => (minutes(card.end) ?? minutes(card.start) + 120))) / 60) : startH + 4
    const span = Math.max(1, Math.min(24, endH) - startH) * 60
    const at = (value) => Math.max(0, Math.min(100, ((value - (startH * 60)) / span) * 100))
    const rows = cards.slice(0, HOME_OUTING_GRID_MAX).map((card) => {
      const s = minutes(card.start)
      const e = minutes(card.end)
      if (s === null) return { ...card, bar: null }
      const left = at(s)
      const right = e !== null && e > s ? at(e) : Math.min(100, left + (90 / span) * 100)
      return { ...card, bar: { left: Number(left.toFixed(1)), width: Number(Math.max(8, right - left).toFixed(1)), open: e === null || e <= s } }
    })
    const hours = []
    for (let hour = startH; hour <= Math.min(24, endH); hour += 1) hours.push(String(hour))
    const nowLine = date === today && clock.minutes >= startH * 60 && clock.minutes <= endH * 60 ? Number(at(clock.minutes).toFixed(1)) : null
    return {
      date, label: dayLabel(date), mode: 'grid', cards: rows, hours, nowLine,
      total: cards.length, more: Math.max(0, cards.length - rows.length),
      liveCount: cards.filter((card) => card.isLive).length,
      href: dayHref(date, today),
    }
  })
}

function buildRosaries(items, colorsById, today, now) {
  return upcoming(items.filter((item) => ['rosaries', 'transfers'].includes(item.category)), now, today, HOME_TYPES_HORIZON_DAYS)
    .sort(byDayAndTime(today))
    .slice(0, HOME_ROSARY_LIMIT)
    .map((item) => {
      const card = baseCard(item, colorsById, today)
      if (item.category === 'transfers') return { ...card, mood: 'evening', moodLabel: 'Traslado' }
      const start = minutes(card.start)
      // Al alba (Rosario de la Aurora) antes de las 10:00; si no, vespertino o nocturno.
      return { ...card, mood: start !== null && start < 600 ? 'dawn' : 'evening', moodLabel: start !== null && start < 600 ? 'Al alba' : 'Vespertino' }
    })
}

// Besamanos: ventana de HOME_KISSING_DAYS días desde el primero pendiente; una
// barra por besamanos con los días que dura, con el color de su hermandad.
function buildKissing(items, colorsById, today, now) {
  const pool = upcoming(items.filter((item) => isKissingDevotionItem(item)), now, today, 21)
  if (!pool.length) return null
  const first = pool.map((item) => startsOn(item, today)).sort()[0]
  const days = Array.from({ length: HOME_KISSING_DAYS }, (_, index) => addDays(first, index))
  const last = days.at(-1)
  const inWindow = pool.filter((item) => startsOn(item, today) <= last)
    .sort((a, b) => `${isExtraordinaryAct(a) ? 0 : 1}|${startsOn(a, today)}|${a.title}`.localeCompare(`${isExtraordinaryAct(b) ? 0 : 1}|${startsOn(b, today)}|${b.title}`))
  // Varias imágenes de un mismo acto conjunto (Besamanos Magno) cuentan como una fila.
  const seen = new Set()
  const rows = []
  for (const item of inWindow) {
    const magno = String(item.title || '').match(/^(Besamanos Magno de [^·]+?)\s*·/)
    const groupKey = magno ? magno[1] : String(item.key || item.id)
    if (seen.has(groupKey)) {
      const row = rows.find((entry) => entry.groupKey === groupKey)
      if (row) {
        row.count += 1
        if (item.organizer) row.organizers.add(item.organizer)
      }
      continue
    }
    seen.add(groupKey)
    const from = days.indexOf(startsOn(item, today))
    const end = dateKey(item.endDate) || item.date
    const to = end >= last ? days.length - 1 : Math.max(from, days.indexOf(end))
    const card = baseCard(item, colorsById, today)
    rows.push({
      ...card,
      groupKey,
      count: 1,
      organizers: new Set(item.organizer ? [item.organizer] : []),
      label: magno ? magno[1] : kissingStopTitle(item.title),
      from: from + 1,
      to: to + 1,
    })
  }
  const shown = rows.slice(0, HOME_KISSING_ROWS).map(({ organizers, ...row }) => {
    const grouped = row.count > 1
    // Acto conjunto: localidad y número de hermandades; si no, la hermandad
    // (sin repetirla cuando coincide con el nombre de la imagen).
    const organizer = grouped
      ? [row.municipality, organizers.size > 1 ? `${organizers.size} hermandades` : row.organizer].filter(Boolean).join(' · ')
      : (row.organizer && row.organizer !== row.label ? row.organizer : '')
    return { ...row, organizer, tag: grouped ? `${row.count} imágenes` : '' }
  })
  const window = inmaculadaWindow(today)
  return {
    days: days.map((day) => ({ date: day, label: dayLabel(day).split(' ').slice(0, 2).join(' '), isFeast: window ? day === window.feast : false })),
    rows: shown,
    total: inWindow.length,
    more: Math.max(0, rows.length - shown.length),
    routeHref: window?.homeVisible && (today <= window.feast || homeInmaculadaHighlight(pool, today)?.kissing.length)
      ? INMACULADA_ROUTE_PATH : '',
  }
}

function buildConcerts(items, colorsById, today, now) {
  return groupHomePasacalles(upcoming(items.filter((item) => item.category === 'concerts'), now, today, 30)
    .sort(byDayAndTime(today)))
    .slice(0, HOME_CONCERT_LIMIT)
    .map((item) => {
      // La banda principal del concierto, con su logo (#home-conciertos).
      const list = Array.isArray(item.bands) ? item.bands : []
      const band = list.find((entry) => entry.isPrimary) || list[0]
      const bands = band?.name ? [{ name: band.name, href: band.href || '', slug: band.slug || String(band.href || '').replace(/^\/bandas\//, ''), logoPath: band.logoPath || '', logoBackground: '' }] : []
      return { ...baseCard(item, colorsById, today), place: item.place || '', bands, jointProgramme: item.jointProgramme || [] }
    })
}

export function buildHomeAgendaTypes({ items = [], today = '', now = new Date(), colorsById = new Map() } = {}) {
  const clock = madridNow(now)
  const day = dateKey(today) || clock.today
  const list = Array.isArray(items) ? items : []
  const outings = buildOutings(list, colorsById, day, now, clock)
  const rosaries = buildRosaries(list, colorsById, day, now)
  const kissing = buildKissing(list, colorsById, day, now)
  const concerts = buildConcerts(list, colorsById, day, now)
  if (!outings.length && !rosaries.length && !kissing && !concerts.length) return null
  // Accesos por tipo: enlaces reales a sus páginas indexables (no pestañas).
  const links = [
    outings.length ? { key: 'outings', label: 'Salidas', href: '/procesiones-de-gloria' } : null,
    kissing ? { key: 'kissing', label: 'Besamanos', href: '/agenda-cofrade/besamanos' } : null,
    rosaries.length ? { key: 'rosaries', label: 'Rosarios y traslados', href: '/agenda-cofrade/rosarios' } : null,
    concerts.length ? { key: 'concerts', label: 'Conciertos', href: '/agenda-cofrade?categoria=concerts#agenda' } : null,
  ].filter(Boolean)
  return { today: day, outings, rosaries, kissing, concerts, links }
}

// Una salida que ya está en «Destacados» no se repite en «Salidas» (30/11/2026).
// Si un día se queda con una sola salida, pasa de parrilla a tarjeta.
export function withoutHighlightedOutings(types, ids = new Set()) {
  if (!types || !ids?.size) return types
  const outings = types.outings
    .map((day) => {
      const cards = day.cards.filter((card) => !ids.has(card.id))
      if (!cards.length) return null
      if (cards.length === day.cards.length) return day
      if (cards.length === 1) return { date: day.date, label: day.label, mode: 'card', cards, href: day.href, total: 1, liveCount: cards[0].isLive ? 1 : 0 }
      return { ...day, cards, total: day.total - (day.cards.length - cards.length), liveCount: cards.filter((card) => card.isLive).length }
    })
    .filter(Boolean)
  return {
    ...types,
    outings,
    links: outings.length ? types.links : types.links.filter((link) => link.key !== 'outings'),
  }
}

// Una tarjeta por acto (HC-MOBILE-AGENDA-01): lo que ya enseña el bloque
// «Agenda cofrade» al abrir la portada (su pestaña inicial) no se repite en
// Salidas, Rosarios y traslados, Besamanos ni Conciertos. keys: claves
// «categoría:id» de la Agenda, las mismas que llevan estas tarjetas.
export function withoutAgendaKeys(types, keys = new Set()) {
  if (!types || !keys?.size) return types
  const keep = (card) => !keys.has(card.key)
  const outings = types.outings
    .map((day) => {
      const cards = day.cards.filter(keep)
      if (!cards.length) return null
      if (cards.length === day.cards.length) return day
      if (cards.length === 1) return { date: day.date, label: day.label, mode: 'card', cards, href: day.href, total: 1, liveCount: cards[0].isLive ? 1 : 0 }
      return { ...day, cards, total: day.total - (day.cards.length - cards.length), liveCount: cards.filter((card) => card.isLive).length }
    })
    .filter(Boolean)
  const rosaries = types.rosaries.filter(keep)
  const concerts = (types.concerts || []).filter(keep)
  let kissing = types.kissing
  if (kissing) {
    // Un besamanos conjunto (varias imágenes) queda: su fila no es una sola cita.
    const rows = kissing.rows.filter((row) => row.count > 1 || keep(row))
    kissing = rows.length ? { ...kissing, rows, total: Math.max(rows.length, kissing.total - (kissing.rows.length - rows.length)) } : null
  }
  if (!outings.length && !rosaries.length && !kissing && !concerts.length) return null
  const present = { outings: outings.length > 0, kissing: Boolean(kissing), rosaries: rosaries.length > 0, concerts: concerts.length > 0 }
  return { ...types, outings, rosaries, kissing, concerts, links: types.links.filter((link) => present[link.key] !== false) }
}

// Escudos de las bandas (lectura cacheada por slug) en salidas y rosarios.
export function bandSlugs(types) {
  if (!types) return []
  const cards = [...types.outings.flatMap((day) => day.cards), ...types.rosaries, ...(types.concerts || [])]
  return [...new Set(cards.flatMap((card) => card.bands.map((band) => band.slug)).filter(Boolean))]
}

export function withBandLogos(types, logosBySlug = {}) {
  if (!types) return types
  const attach = (card) => ({
    ...card,
    bands: card.bands.map((band) => {
      const logo = logosBySlug[band.slug]
      return logo?.logoPath ? { ...band, logoPath: logo.logoPath, logoBackground: logo.background || '' } : band
    }),
  })
  return {
    ...types,
    outings: types.outings.map((day) => ({ ...day, cards: day.cards.map(attach) })),
    rosaries: types.rosaries.map(attach),
    concerts: (types.concerts || []).map(attach),
  }
}
