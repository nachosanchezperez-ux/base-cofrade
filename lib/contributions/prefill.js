// Enlace «Aporta información» desde una ficha, la Agenda, Igualás o Música y
// su lectura en /colabora.
//
// El enlace lleva la ruta de la ficha, su nombre y la categoría; el formulario
// llega con la ficha ya elegida y los campos de esa categoría a la vista. Solo
// se aceptan rutas internas de fichas: nada de dominios externos ni rutas
// arbitrarias en la URL del formulario. La ficha se resuelve en el servidor
// contra el directorio público (lib/contributions/entity-search.js).

import { CATEGORY_KEYS } from './categories.js'

export const PREFILL_TYPES = ['correction', 'new_record']
const ENTITY_PATH = /^\/(hermandades|bandas|imagenes|pasos|marchas|autores)\/[a-z0-9-]{1,120}$/
const MAX_NAME = 120
// Compatibilidad con los enlaces anteriores (?tipo=new_record).
const TYPE_TO_CATEGORY = { correction: 'correccion' }

function cleanName(value) {
  return String(value || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
}

function firstValue(value) {
  return Array.isArray(value) ? value[0] : value
}

export function isEntityPath(path) {
  return ENTITY_PATH.test(String(path || ''))
}

export function contributeHref({ path, name, type = 'correction', category = '' } = {}) {
  const params = new URLSearchParams()
  if (isEntityPath(path)) {
    params.set('ficha', path)
    const label = cleanName(name)
    if (label) params.set('nombre', label)
    if (!category && type !== 'correction' && PREFILL_TYPES.includes(type)) params.set('tipo', type)
  }
  if (CATEGORY_KEYS.includes(category)) params.set('categoria', category)
  const query = params.toString()
  return query ? `/colabora?${query}#aportacion` : '/colabora'
}

export function contributionPrefill(searchParams = {}, origin = 'https://hilocofrade.es') {
  const path = String(firstValue(searchParams.ficha) || '')
  const requestedCategory = String(firstValue(searchParams.categoria) || '')
  const requested = String(firstValue(searchParams.tipo) || '')
  const category = CATEGORY_KEYS.includes(requestedCategory)
    ? requestedCategory
    : TYPE_TO_CATEGORY[requested] || ''

  if (!isEntityPath(path)) {
    return category ? { category, type: '', pageUrl: '', path: '', subject: '', title: '' } : null
  }
  const name = cleanName(firstValue(searchParams.nombre))
  const type = PREFILL_TYPES.includes(requested) ? requested : 'correction'
  const subject = name || 'esta ficha'
  return {
    category: category || (requested === 'new_record' ? '' : 'correccion'),
    type,
    path,
    pageUrl: `${origin}${path}`,
    subject: name,
    title: (type === 'correction' ? `Corrección en ${subject}` : `Información nueva sobre ${subject}`).slice(0, 140),
  }
}
