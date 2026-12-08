// Túnicas de nazareno en la ficha por capítulos. Política pura.
import { habitFields } from './brotherhood-ficha-content.js'
import { isOtherProcessionalStep } from './brotherhood-processional-order.js'

function normalized(value = '') {
  return String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function lowerFirst(value = '') {
  return value ? `${value.charAt(0).toLowerCase()}${value.slice(1)}` : ''
}

// Una línea para el orden del cortejo: túnica · antifaz · cíngulo.
export function habitSummary(fields = []) {
  const pick = (key) => fields.find((field) => field.key === key)?.value || ''
  return [
    pick('tunica'),
    pick('antifaz') ? (/^antifaz/i.test(pick('antifaz')) ? lowerFirst(pick('antifaz')) : `antifaz ${lowerFirst(pick('antifaz'))}`) : '',
    pick('cordon') ? `cíngulo ${lowerFirst(pick('cordon'))}` : '',
  ].filter(Boolean).join(' · ')
}

// Solo los hábitos con algún campo documentado o ilustración publicada, con su resumen.
export function documentedHabits(habits = []) {
  return habits
    .map((habit) => ({ ...habit, fields: habitFields(habit) }))
    .filter((habit) => habit.fields.length > 0 || Boolean(habit.imagenPath))
    .map((habit) => ({ ...habit, summary: habitSummary(habit.fields), pills: habitPills(habit.fields), anchor: `#tunica-${habit.id}` }))
}

// Los tramos con hábito propio deben ir justo delante del paso que
// representan. Las variantes para cargos o penitentes no son otro paso.
export function habitsBeforeSteps(habits = [], steps = []) {
  const result = {}
  if (!habits.length || !steps.length) return result
  const penitential = steps.filter((step) => !isOtherProcessionalStep(step))
  const candidates = penitential.length ? penitential : steps
  const many = habits.length > 1
  const type = (step) => normalized(step.tipo)
  const full = (step) => normalized(`${step.tipo} ${step.nombre}`)
  for (const habit of habits) {
    const name = normalized(habit.nombre)
    let matches = []
    if (/borriquita|entrada.*jerusalen/.test(name)) {
      matches = candidates.filter((step) => /borriquita|entrada.*jerusalen/.test(full(step)))
    } else if (/\b(palio|virgen|dolorosa|maria|senora)\b/.test(name)) {
      matches = candidates.filter((step) => /\bpalio\b/.test(type(step)) || /^(paso de )?palio\b/.test(normalized(step.nombre)))
      if (!matches.length) matches = candidates.filter((step) => /\b(virgen|dolorosa|maria|senora)\b/.test(full(step)) && !/\b(misterio|cristo|jesus)\b/.test(type(step)))
    } else if (/\b(cristo|senor|misterio|jesus)\b/.test(name)) {
      const specific = name.replace(/^(cortejo|tramos?|nazarenos?)\s+(del?|de la)\s+(paso\s+(del?|de la)\s+)?/, '').trim()
      if (specific.includes(' ')) matches = candidates.filter((step) => full(step).includes(specific))
      if (matches.length !== 1) matches = candidates.filter((step) => !/\bpalio\b/.test(type(step)) && /\b(cristo|senor|misterio|jesus|nazareno)\b/.test(full(step)) && !/entrada.*jerusalen|borriquita/.test(full(step)))
    }
    const step = matches.length === 1 ? matches[0] : candidates[0]
    ;(result[step.id] ||= []).push({ ...habit, label: many ? habit.nombre : '' })
  }
  return result
}

// Nombre corto para elegir entre hábitos: «Cortejo del paso de palio» → «Palio».
export function habitShortName(name = '') {
  const value = String(name || '').trim().replace(/^(cortejo|tramos?|nazarenos)\s+(del?|de la)\s+(paso\s+(del?|de la)\s+)?/i, '')
  return value ? `${value.charAt(0).toUpperCase()}${value.slice(1)}` : ''
}

// Prendas que cambian entre hábitos de la misma Hermandad (p. ej. el cíngulo).
export function habitDifferences(habits = []) {
  if (habits.length < 2) return new Set()
  const keys = new Set(habits.flatMap((habit) => (habit.fields || []).map((field) => field.key)))
  return new Set([...keys].filter((key) => {
    const values = habits.map((habit) => normalized((habit.fields || []).find((field) => field.key === key)?.value || ''))
    return new Set(values).size > 1
  }))
}

// Pastillas del tramo en el orden del cortejo: solo prendas con valor breve.
export function habitPills(fields = [], max = 28) {
  return ['tunica', 'antifaz', 'cordon']
    .map((key) => fields.find((field) => field.key === key))
    .filter(Boolean)
    .map((field) => ({ key: field.key, ...habitFieldDisplay(field) }))
    .filter((pill) => pill.value.length <= max)
}

// «Serigrafiado con borde rojo» / «… blanco» → prefijo común («Serigrafiado con
// borde») y lo que cambia («rojo», «blanco»). Solo si el prefijo tiene al menos
// dos palabras y a todos les queda algo; si no, los valores tal cual.
function sharedPrefix(values = []) {
  const words = values.map((value) => value.split(/\s+/).filter(Boolean))
  if (words.some((list) => !list.length)) return { prefix: '', values }
  let n = 0
  while (words.every((list) => list.length > n + 1 && normalized(list[n]) === normalized(words[0][n]))) n += 1
  if (n < 2) return { prefix: '', values }
  return { prefix: words[0].slice(0, n).join(' '), values: words.map((list) => list.slice(n).join(' ')) }
}

// Comparación entre hábitos de la misma Hermandad: las prendas que cambian, con
// el valor de cada hábito ('' si no consta), y las que comparten todos.
export function habitComparison(habits = []) {
  const changes = habitDifferences(habits)
  const seen = new Map()
  for (const habit of habits) for (const field of habit.fields || []) if (!seen.has(field.key)) seen.set(field.key, field.label)
  const changed = []
  const common = []
  for (const [key, label] of seen) {
    const values = habits.map((habit) => (habit.fields || []).find((field) => field.key === key)?.value || '')
    if (changes.has(key)) changed.push({ key, label, ...sharedPrefix(values) })
    else common.push({ key, label, value: values[0] })
  }
  return { changed, common }
}

// Sin repetir la prenda en su descripción:
// «Antifaz» + «Antifaz de terciopelo morado» → «Antifaz» + «Terciopelo morado».
// «Túnica» + «Túnica y capa blancas» → «Túnica y capa» + «Blancas».
// «Antifaz» + «Antifaz azul» → «Antifaz» + «Azul».
export function habitFieldDisplay(field = {}) {
  const label = String(field.label || '')
  const value = String(field.value || '').trim()
  const words = value.split(/\s+/)
  if (!label || normalized(words[0]) !== normalized(label) || words.length < 2) return { label, value }
  if (/^(de|del)$/i.test(words[1])) return { label, value: upperFirst(words.slice(2).join(' ')) }
  if (/^y$/i.test(words[1])) return words.length >= 4 ? { label: `${label} y ${words[2].toLowerCase()}`, value: upperFirst(words.slice(3).join(' ')) } : { label, value }
  return { label, value: upperFirst(words.slice(1).join(' ')) }
}

function upperFirst(value = '') {
  return value ? `${value.charAt(0).toUpperCase()}${value.slice(1)}` : ''
}

// «Cortejo del paso de Cristo» → { kicker: 'Cortejo del paso de', name: 'Cristo' }.
export function habitTitle(name = '') {
  const full = String(name || '').trim()
  const short = habitShortName(full)
  if (!short || short === full) return { kicker: '', name: full }
  return { kicker: full.slice(0, full.length - short.length).trim(), name: short }
}
