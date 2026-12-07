// Agenda por días (#agenda-por-dia): dentro de cada mes, la fecha va una vez en
// la cabecera del día y no en cada tarjeta. Los actos conjuntos («Besamanos
// Magno de Estepa · Nuestra Señora…», uno por imagen) se juntan en una sola
// tarjeta desplegable. Módulo puro (node --test).
import { agendaTemporalDateInfo } from './agenda-temporal-display.js'

export const AGENDA_JOINT_MIN = 3

// «Besamanos Magno de Estepa · Nuestra Señora de los Remedios» → «Besamanos
// Magno de Estepa». Sin « · », el acto no es parte de uno conjunto.
export function agendaJointTitle(title = '') {
  const text = String(title || '').trim()
  const index = text.indexOf(' · ')
  return index > 0 ? text.slice(0, index).trim() : ''
}

export function agendaJointPart(title = '') {
  const text = String(title || '').trim()
  const index = text.indexOf(' · ')
  return index > 0 ? text.slice(index + 3).trim() : text
}

function displayDate(item = {}) {
  return item.temporalDate || item.date || ''
}

function jointKey(item = {}) {
  const prefix = agendaJointTitle(item.title)
  if (!prefix) return ''
  return [displayDate(item), item.category || '', item.municipality || '', prefix.toLocaleLowerCase('es')].join('|')
}

// items: ya filtrados y ordenados. Devuelve [{ key, date, label, count, entries }]
// con entries = { kind: 'item', item } | { kind: 'joint', key, title, items }.
export function groupAgendaDays(items = [], { minJoint = AGENDA_JOINT_MIN } = {}) {
  const days = []
  const byDate = new Map()
  for (const item of Array.isArray(items) ? items : []) {
    const date = displayDate(item)
    if (!byDate.has(date)) {
      const info = item.temporalDateInfo || agendaTemporalDateInfo(date)
      const day = { key: date || 'sin-fecha', date, label: info.weekdayLabel, items: [] }
      days.push(day)
      byDate.set(date, day)
    }
    byDate.get(date).items.push(item)
  }

  return days.map((day) => {
    const sizes = new Map()
    for (const item of day.items) {
      const key = jointKey(item)
      if (key) sizes.set(key, (sizes.get(key) || 0) + 1)
    }
    const entries = []
    const joints = new Map()
    for (const item of day.items) {
      const key = jointKey(item)
      if (key && (sizes.get(key) >= minJoint || isPasacallesJoint(agendaJointTitle(item.title), item.category))) {
        if (!joints.has(key)) {
          const joint = { kind: 'joint', key: isPasacallesJoint(agendaJointTitle(item.title), item.category) ? `acto-pasacalles-${day.key}` : `conjunto-${day.key}-${entries.length}`, title: agendaJointTitle(item.title), items: [] }
          joints.set(key, joint)
          entries.push(joint)
        }
        joints.get(key).items.push(item)
      } else {
        entries.push({ kind: 'item', item })
      }
    }
    return { key: day.key, date: day.date, label: day.label, count: day.items.length, entries }
  })
}

// Lo que tienen en común los actos de un conjunto (localidad, lugar, horario y
// fechas): se muestra una vez en la tarjeta conjunta.
export function agendaJointSummary(items = []) {
  const first = items[0] || {}
  const same = (field) => items.every((item) => (item[field] || '') === (first[field] || '')) ? (first[field] || '') : ''
  const organizers = new Set(items.map((item) => item.organizer).filter(Boolean))
  return {
    municipality: same('municipality'),
    place: same('place'),
    timeText: same('timeText') || (same('startTime') ? `${first.startTime}${same('endTime') ? `–${first.endTime}` : ''} h` : ''),
    date: first.date || '',
    endDate: items.reduce((max, item) => (item.endDate && item.endDate > max ? item.endDate : max), first.endDate || first.date || ''),
    categoryLabel: first.categoryLabel || '',
    category: first.category || '',
    organizerCount: organizers.size,
    count: items.length,
  }
}

// Pasacalles: varias salidas musicales del mismo acto, no varios conciertos.
export function isPasacallesJoint(title = '', category = '') {
  return category === 'concerts' && /^pasacalles de la inmaculada$/i.test(title.trim())
}

export function pasacallesProgramme(items = []) {
  return [...items].sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')))
    .map(item => ({ key: item.key, time: String(item.startTime || '').slice(0, 5),
      name: item.bands?.[0]?.name || agendaJointPart(item.title),
      href: item.bands?.[0]?.href || item.organizerHref || '' }))
}

// Solo agrupa en la presentación de portada; no cambia los actos ni sus fuentes.
export function groupHomePasacalles(items = []) {
  const groups = new Map()
  for (const item of items) {
    if (!isPasacallesJoint(agendaJointTitle(item.title), item.category)) continue
    const key = jointKey(item)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  const shown = new Set()
  return items.flatMap(item => {
    const key = jointKey(item)
    const group = groups.get(key)
    if (!group) return [item]
    if (shown.has(key)) return []
    shown.add(key)
    return [{ ...item, key: 'pasacalles-' + displayDate(item), title: agendaJointTitle(item.title), organizer: 'Ayuntamiento de Sevilla',
      organizerHref: '', href: '/agenda-cofrade?categoria=concerts#acto-pasacalles-' + displayDate(item), endTime: '',
      jointProgramme: pasacallesProgramme(group), bands: [], music: [] }]
  })
}
