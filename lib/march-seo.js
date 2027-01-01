// Descripción de la Marcha para buscadores y redes. Módulo puro.
//
// Se usa el resumen editorial cuando cuenta algo de la obra (dedicatoria,
// estreno, origen). Muchos resúmenes solo anotan de qué listado salió la marcha
// y se repiten en decenas de fichas: ahí se componen los datos de la ficha.
import { sentenceSeoDescription } from './seo.js'

const INTERNAL_NOTE = /tipo de novedad|pendiente de|corroboraci[oó]n|anunciad[oa] para|listado oficial consultado/i
const INVENTORY = /documentad[oa]|patrimonio musical|archivo musical|repertorio|cat[aá]logo/i
const CONTENT = /dedicad[oa]s? a|estren[oóa]|compuest[oa]|inspirad[oa]|adaptad[oa]|conmemora/i
// Por debajo de esta longitud el resumen se completa con más datos.
const SHORT_LENGTH = 110

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function sentence(value) {
  return /[.!?…]$/.test(value) ? value : `${value}.`
}

function joinNames(names) {
  if (names.length < 2) return names[0] || ''
  const last = names.at(-1)
  return `${names.slice(0, -1).join(', ')} ${/^h?[ií](?![aeou])/i.test(last) ? 'e' : 'y'} ${last}`
}

function namesByRole(authors, role) {
  return [...new Set(authors.filter((author) => author.role === role).map((author) => clean(author.name)).filter(Boolean))]
}

function normalized(value) {
  return clean(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function nameWords(value) {
  return (normalized(value).match(/[\p{L}\d]+/gu) || []).filter((word) => word.length > 2)
}

// «Abel Moreno» vale por «Abel Moreno Gómez»: bastan dos palabras seguidas.
function mentions(text, name) {
  const haystack = ` ${nameWords(text).join(' ')} `
  const words = nameWords(name)
  if (words.length < 2) return words.length === 1 && haystack.includes(` ${words[0]} `)
  return words.slice(1).some((word, index) => haystack.includes(` ${words[index]} ${word} `))
}

// La misma dedicatoria puede venir dos veces, una con más explicación.
function dedicateeNames(dedications) {
  const names = [...new Set(dedications.map((item) => clean(item.name)).filter(Boolean))]
  return names.filter((name) => !names.some((other) => other !== name && name.startsWith(other)))
}

const ENSEMBLES = {
  'banda de musica': 'banda de música',
  'cornetas y tambores': 'cornetas y tambores',
  'agrupacion musical': 'agrupación musical',
}

function usefulSummary(value) {
  const text = clean(value)
  if (!text || INTERNAL_NOTE.test(text)) return ''
  return INVENTORY.test(text) && !CONTENT.test(text) ? '' : sentence(text)
}

export function marchSeoDescription(march = {}) {
  const authors = march.authors || []
  const composers = namesByRole(authors, 'composer')
  const adapters = [...namesByRole(authors, 'adapter'), ...namesByRole(authors, 'arranger')]
  const summary = usefulSummary(march.summary)
  const parts = []

  if (!composers.some((name) => mentions(summary, name))) {
    const ensemble = summary ? '' : ENSEMBLES[normalized(march.musicType)]
    if (composers.length) parts.push(`Obra de ${joinNames(composers)}${ensemble ? ` para ${ensemble}` : ''}.`)
    else if (adapters.length && !adapters.some((name) => mentions(summary, name))) parts.push(`Adaptación de ${joinNames(adapters)}.`)
  }

  if (summary) {
    parts.push(summary)
  } else {
    const dedicatees = dedicateeNames(march.dedications || [])
    if (dedicatees.length) parts.push(sentence(`Dedicatoria: ${joinNames(dedicatees)}`))
    if (/^\d{4}$/.test(String(march.compositionYear || ''))) parts.push(`Compuesta en ${march.compositionYear}.`)
    if (march.premiereBand?.name) parts.push(sentence(`Estreno: ${clean(march.premiereBand.name)}`))
  }

  if (parts.join(' ').length < SHORT_LENGTH) {
    const count = march.documentedPerformances || 0
    if (count) parts.push(`${count} ${count === 1 ? 'interpretación documentada' : 'interpretaciones documentadas'} en crucetas musicales.`)
    if (march.listenings?.length) parts.push('Grabaciones disponibles.')
  }
  if (!parts.length) parts.push(`${clean(march.name)}, ${clean(march.workType || 'Marcha procesional').toLowerCase()} en Hilo Cofrade.`)

  return sentenceSeoDescription(parts.join(' '))
}
