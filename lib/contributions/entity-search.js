// Buscador de fichas de Colabora: filtra el directorio público ya cacheado
// (Hermandades, bandas, pasos e imágenes) sin consultar la base en cada tecla.
// Solo devuelve lo imprescindible para elegir: nada de datos internos.
// Módulo puro para probarlo con node --test.

import { ENTITY_KIND_LABELS, ENTITY_KINDS } from './categories.js'

const STOP_WORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'hermandad', 'cofradia'])

export function normalizeSearch(value = '') {
  return String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim()
}

function tokens(query) {
  const words = normalizeSearch(query).split(' ').filter(Boolean)
  const meaningful = words.filter((word) => !STOP_WORDS.has(word))
  return meaningful.length ? meaningful : words
}

export function parseEntityKinds(value) {
  const requested = String(value || '').split(',').map((item) => item.trim()).filter((item) => ENTITY_KINDS.includes(item))
  return requested.length ? [...new Set(requested)] : ENTITY_KINDS
}

// directory: filas de getPublicEntityDirectory() → { id, kind, name, officialName, href, context, keywords }.
export function searchContributionEntities(directory, query, { kinds = ENTITY_KINDS, limit = 8 } = {}) {
  const words = tokens(query)
  if (!words.length || normalizeSearch(query).length < 2) return []
  const allowed = new Set(kinds)
  const kindOrder = new Map(kinds.map((kind, index) => [kind, index]))
  const matches = []
  for (const item of directory || []) {
    if (!item?.id || !allowed.has(item.kind) || !item.name) continue
    const name = normalizeSearch(item.name)
    const official = normalizeSearch(item.officialName)
    const context = normalizeSearch(item.context)
    const haystack = `${name} ${official} ${context}`
    if (!words.every((word) => haystack.includes(word))) continue
    let score = 0
    for (const word of words) {
      if (name.startsWith(word) || name.includes(` ${word}`)) score += 10
      else if (name.includes(word)) score += 6
      else if (official.includes(word)) score += 3
      else score += 1
    }
    if (name === normalizeSearch(query)) score += 50
    matches.push({ item, score })
  }
  return matches
    .sort((a, b) => b.score - a.score
      || (kindOrder.get(a.item.kind) ?? 9) - (kindOrder.get(b.item.kind) ?? 9)
      || a.item.name.localeCompare(b.item.name, 'es'))
    .slice(0, Math.max(1, Math.min(limit, 12)))
    .map(({ item }) => ({
      id: item.id,
      kind: item.kind,
      label: ENTITY_KIND_LABELS[item.kind] || '',
      name: String(item.name).slice(0, 160),
      context: String(item.context || '').slice(0, 160),
      href: String(item.href || ''),
    }))
}

// La ficha desde la que se llega a Colabora (?ficha=/hermandades/x).
export function findEntityByPath(directory, path) {
  const item = (directory || []).find((row) => row?.href === path && ENTITY_KINDS.includes(row.kind))
  return item ? { id: item.id, kind: item.kind, label: ENTITY_KIND_LABELS[item.kind], name: item.name, context: item.context || '', href: item.href } : null
}
