import { PROGRAMME_DAYS, PROGRAMME_PATH, PROGRAMME_YEAR, REFERENCE_YEAR, normalizeSearch } from './holy-week-programme.js'
import { REFERENCE_DAY_OFFSET, shiftIsoDate } from './holy-week-programme-app.js'

const clean = (value) => normalizeSearch(value).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

const dayNames = [
  ['madrugada', /\b(madruga|madrugada)\b/],
  ...PROGRAMME_DAYS.filter(({ id }) => id !== 'madrugada').map(({ id, name }) => [id, new RegExp(`\\b${clean(name)}\\b`)]),
]

export function getForemenRosterIntent(question) {
  const q = clean(question).replace(/\bviernes santo (?:de |en la )?madrugada\b/g, 'madrugada')
  const day = dayNames.find(([, pattern]) => pattern.test(q))?.[0] || ''
  const role = /\bcapataces\b/.test(q) || /\b(quien|quienes)\s+(manda[n]?|dirige[n]?|lleva[n]?)\s+los\s+pasos\b/.test(q)
  if (!role || (!day && !/\bsemana santa\b/.test(q))) return null

  // No confundir un listado con una pregunta por una persona, un solo paso o
  // una consulta compuesta. Lo que no reconoce el piloto sigue su flujo normal.
  if (/\b(autores|bandas|musica|cuantos|cuantas|cambios|anteriores|nombramiento|primeros|historicos)\b/.test(q)) return null
  const rest = (day ? q.replace(dayNames.find(([id]) => id === day)[1], '') : q)
    .replace(/\b(quien|quienes)\s+(manda[n]?|dirige[n]?|lleva[n]?)\s+los\s+pasos\b/g, '')
    .replace(/\b(capataces|semana santa|madruga|madrugada|sevilla|capital|provincia|provincial|toda|todas|toda la provincia|lista|listado|dame|dime|cuales|quienes|son|ver|de|del|en|el|la|los|las|y|para|\d{4})\b/g, ' ')
    .trim().replace(/\s+/g, ' ')
  if (rest) return null
  const years = [...new Set(q.match(/\b\d{4}\b/g) || [])].map(Number)
  if (years.length > 1) return null
  const scope = /\b(provincia|provincial)\b/.test(q) ? 'provincia' : 'sevilla'
  return { day, year: years[0] || PROGRAMME_YEAR, scope }
}

export function foremenRosterQuestion({ year, scope, day }) {
  const name = PROGRAMME_DAYS.find(({ id }) => id === day)?.name
  const territory = scope === 'provincia' ? 'la provincia de Sevilla' : 'Sevilla capital'
  return `Capataces de la Semana Santa de ${territory} ${year}${name ? ` · ${name}` : ''}`
}

export function foremenScopeLabel(scope) {
  return scope === 'provincia' ? 'Provincia de Sevilla (sin la capital)' : 'Sevilla capital'
}

const roles = new Set(['capataz', 'capataces', 'capataz general', 'capataz de paso', 'capataz del paso'])
export function isRosterForeman(role) {
  return roles.has(clean(role))
}

function periodCoversDate(row, date) {
  const year = Number(date.slice(0, 4))
  const start = row.date_from || (row.year_from ? `${row.year_from}-01-01` : '')
  const end = row.date_to || (row.year_to ? `${row.year_to}-12-31` : '')
  if (!start || start > date || (end && end < date)) return false
  // Una designación sin final no certifica por sí sola todas las futuras
  // ediciones. Hace falta que arranque en el año consultado o lo cubra un
  // mandato con un final explícito.
  return Boolean(end) || Number(start.slice(0, 4)) === year
}

function namesFor(periods, predicate, agents) {
  return [...new Set(periods.filter(predicate)
    .map((row) => agents.get(row.agent_entity_id)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
}

function currentWithoutEdition(row, date) {
  const year = Number(date.slice(0, 4))
  return row.is_current && !row.date_to && !row.year_to
    && (!row.date_from || row.date_from <= date) && (!row.year_from || row.year_from <= year)
}

export function rosterSteps(programmeDays, { scope, day }) {
  return programmeDays.filter((entry) => !day || entry.id === day).flatMap((entry) => (
    (scope === 'provincia' ? entry.provinceItems : entry.items) || []
  ).flatMap((brotherhood) => (brotherhood.cortejo || []).filter((step) => !step.kind).map((step) => ({
    dayId: entry.id,
    day: entry.name,
    date: entry.date,
    brotherhood: brotherhood.name,
    municipality: scope === 'provincia' ? brotherhood.municipality : '',
    title: step.title,
    slug: step.href?.startsWith('/pasos/') ? step.href.slice('/pasos/'.length) : '',
    href: step.href || brotherhood.href,
  }))))
}

export function buildForemenResponse(intent, steps = [], periods = [], stepIds = new Map(), agents = new Map()) {
  const { year, scope, day } = intent
  const title = `Capataces · ${foremenScopeLabel(scope)} · ${year}`
  const base = { path: [], entities: [], items: [], followUps: [], context: null, foremenRoster: intent }
  if (![REFERENCE_YEAR, PROGRAMME_YEAR].includes(year)) {
    return { ...base, kind: 'not_documented', answer: `${title}. Este listado admite ${PROGRAMME_YEAR} y ${REFERENCE_YEAR}.` }
  }

  const byStep = new Map()
  for (const row of periods) {
    if (row.status !== 'published' || !isRosterForeman(row.role_name)) continue
    const list = byStep.get(row.step_entity_id) || []
    list.push(row)
    byStep.set(row.step_entity_id, list)
  }

  let documented = 0
  let withCurrent = 0
  const items = steps.map((step) => {
    const rows = byStep.get(stepIds.get(step.slug)) || []
    const date2026 = shiftIsoDate(step.date, -REFERENCE_DAY_OFFSET)
    const names = namesFor(rows, (row) => periodCoversDate(row, year === PROGRAMME_YEAR ? step.date : date2026), agents)
    if (names.length) documented++
    const current = year === PROGRAMME_YEAR && !names.length ? namesFor(rows, (row) => currentWithoutEdition(row, step.date), agents) : []
    if (current.length) withCurrent++
    const reference = year === PROGRAMME_YEAR && !names.length && !current.length
      ? namesFor(rows, (row) => periodCoversDate(row, date2026), agents)
      : []
    const personnel = names.length ? names.join(' · ') : year === PROGRAMME_YEAR ? 'Sin confirmar' : 'Sin dato documentado'
    return {
      group: step.day,
      label: `${step.brotherhood} · ${step.title}`,
      meta: [step.municipality, personnel, current.length ? `Vigente en ficha: ${current.join(' · ')}` : '', reference.length ? `Referencia de 2026: ${reference.join(' · ')}` : ''].filter(Boolean).join(' · '),
      href: step.href,
    }
  })

  const editionNote = year === REFERENCE_YEAR ? ' Los pasos se muestran según el Programa de Mano actual; los nombres corresponden a 2026.' : ''
  const coverage = items.length ? `${documented} de ${items.length} pasos con capataz documentado.` : 'El Programa de Mano no contiene pasos para esos filtros.'
  const currentNote = withCurrent ? ` En ${withCurrent === 1 ? 'otro paso' : `otros ${withCurrent} pasos`} se indica el capataz vigente en ficha, sin confirmación para ${year}.` : ''
  return {
    ...base,
    kind: items.length ? 'answer' : 'not_documented',
    answer: `${title}. ${coverage}${currentNote}${editionNote}`,
    items,
    links: [{ label: 'Programa de Mano', href: day ? `${PROGRAMME_PATH}/${day}` : PROGRAMME_PATH }],
  }
}
