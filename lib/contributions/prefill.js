// Enlace «Aporta o corrige» desde una ficha y su lectura en /colabora.
//
// La ficha pasa su ruta y su nombre; el formulario llega con el tipo, el título
// y la URL ya rellenos. Solo se aceptan rutas internas de fichas: nada de
// dominios externos ni rutas arbitrarias en la URL del formulario.

export const PREFILL_TYPES = ['correction', 'new_record']
const ENTITY_PATH = /^\/(hermandades|bandas|imagenes|pasos|marchas|autores)\/[a-z0-9-]{1,120}$/
const MAX_NAME = 120

function cleanName(value) {
  return String(value || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
}

function firstValue(value) {
  return Array.isArray(value) ? value[0] : value
}

export function contributeHref({ path, name, type = 'correction' } = {}) {
  if (!ENTITY_PATH.test(String(path || ''))) return '/colabora'
  const params = new URLSearchParams({ ficha: path })
  const label = cleanName(name)
  if (label) params.set('nombre', label)
  if (type !== 'correction' && PREFILL_TYPES.includes(type)) params.set('tipo', type)
  return `/colabora?${params.toString()}#aportacion`
}

export function contributionPrefill(searchParams = {}, origin = 'https://hilocofrade.es') {
  const path = String(firstValue(searchParams.ficha) || '')
  if (!ENTITY_PATH.test(path)) return null
  const name = cleanName(firstValue(searchParams.nombre))
  const requested = String(firstValue(searchParams.tipo) || '')
  const type = PREFILL_TYPES.includes(requested) ? requested : 'correction'
  const subject = name || 'esta ficha'
  return {
    type,
    pageUrl: `${origin}${path}`,
    subject: name,
    title: (type === 'correction' ? `Corrección en ${subject}` : `Información nueva sobre ${subject}`).slice(0, 140),
  }
}
