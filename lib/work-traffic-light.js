// HC-SEMAFORO-01 · «Dónde trabajar hoy» por ficha y por municipio (lógica pura).
//
// Dos señales que ya existen, sin mezclarlas en un solo color:
//   · el color es la Profundidad documental de la ficha (lib/entity-depth.js);
//   · Google va aparte: si su URL ha aparecido en la Búsqueda en 90 días.
// Mezcladas, el 28/12/2026 salían en ámbar 527 de 593 fichas solo porque Google
// apenas rastrea la web: el color no distinguía dónde hay trabajo editorial.
// Solo ordena el trabajo: no publica, no despublica ni cambia el SEO.

import { ENTITY_DEPTH_LEVELS } from './entity-depth.js'

export const TRAFFIC_TYPES = ['brotherhood', 'band']

export const TRAFFIC_LIGHTS = {
  red: { label: 'Rojo', meaning: 'Falta información básica' },
  amber: { label: 'Ámbar', meaning: 'Hay que completarla' },
  green: { label: 'Verde', meaning: 'Ficha sólida' },
}

const LIGHT_ORDER = { red: 0, amber: 1, green: 2 }
const SOLID = ENTITY_DEPTH_LEVELS.solid.min
const DEVELOPING = ENTITY_DEPTH_LEVELS.developing.min
const DAY = 86_400_000

export function normalizePagePath(value) {
  let path = String(value || '').trim()
  if (/^https?:\/\//i.test(path)) {
    try { path = new URL(path).pathname } catch { return '' }
  }
  path = path.split(/[?#]/)[0]
  try { path = decodeURI(path) } catch { /* se compara tal cual */ }
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

// Search Console devuelve una fila por URL; las variantes de una misma ruta
// (www, barra final) se suman y su posición se pondera por impresiones.
export function searchPagesByPath(rows = []) {
  const map = new Map()
  for (const row of rows) {
    const path = normalizePagePath(row?.page)
    if (!path) continue
    const impressions = Number(row.impressions) || 0
    const current = map.get(path) || { clicks: 0, impressions: 0, weighted: 0 }
    current.clicks += Number(row.clicks) || 0
    current.impressions += impressions
    current.weighted += (Number(row.position) || 0) * impressions
    map.set(path, current)
  }
  return new Map([...map].map(([path, item]) => [path, {
    clicks: item.clicks,
    impressions: item.impressions,
    position: item.impressions ? item.weighted / item.impressions : null,
  }]))
}

export function daysUntil(date, today) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(date || ''))) return null
  const days = Math.round((Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY)
  return days >= 0 ? days : null
}

export function lightFor(score) {
  if (score < DEVELOPING) return 'red'
  return score < SOLID ? 'amber' : 'green'
}

// null → Search Console sin conectar o sin respuesta: no se afirma nada.
export function googleState(search) {
  if (!search) return null
  return search.impressions > 0 ? 'visible' : 'hidden'
}

export function nextStep({ light, google, gaps = [] }) {
  if (light === 'green' && google === 'hidden') return 'Darla a conocer: conseguir enlaces hacia la ficha'
  return gaps[0]?.label || 'Sin tareas pendientes'
}

// Orden de trabajo: suma la cercanía del próximo acto (hasta 40), lo que Google
// ya enseña (hasta 30) y lo que le falta a la ficha (hasta 30).
export function workPriority({ score, search, days }) {
  const near = days === null ? 0 : days <= 14 ? 40 : days <= 45 ? 25 : days <= 100 ? 10 : 0
  const demand = search?.impressions ? Math.min(30, 10 + Math.round(Math.log2(search.impressions + 1) * 4)) : 0
  const gap = Math.round((100 - score) * 0.3)
  return near + demand + gap
}

export function buildTrafficItems(items = [], { searchPages = null, today }) {
  return items.filter((item) => TRAFFIC_TYPES.includes(item.entityType)).map((item) => {
    const search = searchPages
      ? searchPages.get(normalizePagePath(item.publicHref)) || { clicks: 0, impressions: 0, position: null }
      : null
    const light = lightFor(item.score)
    const google = googleState(search)
    const days = daysUntil(item.nextActivityDate, today)
    const result = { ...item, search, light, google, days }
    return { ...result, step: nextStep(result), priority: workPriority(result) }
  }).sort(compareWork)
}

// Qué completar: solo fichas rojas o ámbar. Qué difundir: las sólidas que Google no enseña.
export const toComplete = (items = []) => items.filter((item) => item.light !== 'green')
export const toPromote = (items = []) => items.filter((item) => item.light === 'green' && item.google === 'hidden')

export function compareWork(a, b) {
  return b.priority - a.priority || a.score - b.score || a.name.localeCompare(b.name, 'es')
}

// Un municipio no se tiñe por una sola ficha: rojo si al menos un tercio de sus
// fichas está en rojo; verde si no hay ninguna roja y al menos la mitad es verde.
export function municipalityLight({ total, red, green }) {
  if (!total) return 'amber'
  if (red / total >= 1 / 3) return 'red'
  return red === 0 && green / total >= 0.5 ? 'green' : 'amber'
}

export function buildMunicipalities(items = []) {
  const groups = new Map()
  for (const item of items) {
    const key = item.municipality?.id || 'none'
    if (!groups.has(key)) groups.set(key, { id: key, name: item.municipality?.name || 'Sin municipio', province: item.municipality?.province || '', items: [] })
    groups.get(key).items.push(item)
  }
  return [...groups.values()].map(({ items: list, ...group }) => {
    const count = (light) => list.filter((item) => item.light === light).length
    const counts = { total: list.length, red: count('red'), amber: count('amber'), green: count('green') }
    const sorted = [...list].sort(compareWork)
    return {
      ...group,
      ...counts,
      brotherhoods: list.filter((item) => item.entityType === 'brotherhood').length,
      bands: list.filter((item) => item.entityType === 'band').length,
      average: Math.round(list.reduce((sum, item) => sum + item.score, 0) / list.length),
      visible: list.every((item) => item.google === null) ? null : list.filter((item) => item.google === 'visible').length,
      light: municipalityLight(counts),
      first: sorted.find((item) => item.light !== 'green') || null,
    }
  }).sort((a, b) => LIGHT_ORDER[a.light] - LIGHT_ORDER[b.light] || b.red - a.red || b.total - a.total || a.name.localeCompare(b.name, 'es'))
}

export function countLights(items = []) {
  return items.reduce((counts, item) => ({ ...counts, [item.light]: counts[item.light] + 1 }), { red: 0, amber: 0, green: 0 })
}
