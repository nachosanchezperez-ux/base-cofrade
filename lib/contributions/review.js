// Bandeja editorial de Colabora: de una aportación a lo que el Panel necesita
// para revisarla y darla de alta sin volver a teclear. Nada se publica solo:
// estas funciones solo preparan valores por defecto de formularios del Panel.
// Módulo puro para probarlo con node --test.

import { CATEGORY_LABELS, CONTRIBUTOR_PROFILES, contributionCategory } from './categories.js'

const TEXT = (value, max = 2000) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function normalizeName(value = '') {
  return String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim()
}

// Payload válido o, para aportaciones antiguas, uno vacío.
export function contributionData(contribution) {
  const payload = contribution?.payload && typeof contribution.payload === 'object' ? contribution.payload : {}
  return {
    category: contribution?.category || payload.category || '',
    entity: payload.entity || null,
    band: payload.band || null,
    profile: typeof payload.profile === 'string' ? payload.profile : '',
    fields: payload.fields && typeof payload.fields === 'object' ? payload.fields : {},
  }
}

// Filas «etiqueta → valor» para la ficha de la aportación en el Panel.
export function contributionFieldRows(contribution) {
  const data = contributionData(contribution)
  const category = contributionCategory(data.category)
  if (!category) return []
  const rows = []
  const profile = CONTRIBUTOR_PROFILES.find(([key]) => key === data.profile)
  if (profile) rows.push(['Quien aporta', profile[1]])
  if (data.entity?.name) rows.push([category.entity?.label || 'Ficha', `${data.entity.name}${data.entity.id ? '' : ' (no está en Hilo Cofrade)'}`])
  if (data.band?.name) rows.push(['Banda', `${data.band.name}${data.band.id ? '' : ' (no está en Hilo Cofrade)'}`])
  for (const definition of category.fields) {
    const value = data.fields[definition.name]
    if (!value) continue
    const label = definition.options?.find(([key]) => key === value)?.[1] || value
    rows.push([definition.label, label])
  }
  return rows
}

export function categoryLabel(contribution) {
  return CATEGORY_LABELS[contributionData(contribution).category] || ''
}

const ACT_KIND_TO_QUICK_TYPE = {
  'Procesión de Gloria': 'gloria',
  'Procesión extraordinaria': 'procesion-extraordinaria',
  Traslado: 'traslado',
  'Romería': 'romeria',
  Triduo: 'triduo',
  Quinario: 'quinario',
  Septenario: 'septenario',
  Novena: 'novena',
  Besamanos: 'besamanos',
  'Besapiés': 'besapies',
  'Función principal': 'funcion-principal',
  'Vía Crucis': 'via-crucis',
}

function quickTypeFor(kind, time) {
  if (kind === 'Rosario') return time && time < '12:00' ? 'rosario-aurora' : 'rosario-vespertino'
  return ACT_KIND_TO_QUICK_TYPE[kind] || ''
}

function municipalityIdFor(name, municipalities = []) {
  const wanted = normalizeName(name)
  if (!wanted) return ''
  return municipalities.find((item) => normalizeName(item.name) === wanted)?.id || ''
}

// Valores iniciales del alta rápida de la Agenda (/panel/agenda/nuevo).
export function quickActDefaults(contribution, { municipalities = [], brotherhoodIds = new Set() } = {}) {
  const data = contributionData(contribution)
  const fields = data.fields
  const brotherhoodId = data.entity?.kind === 'brotherhood' && brotherhoodIds.has(data.entity.id) ? data.entity.id : ''
  const placeText = TEXT(fields.place, 160)
  return {
    contributionId: contribution.id,
    title: brotherhoodId ? '' : TEXT(contribution.title, 160),
    description: TEXT(fields.details || (data.category ? '' : contribution.description), 2000),
    typeKey: quickTypeFor(fields.act_kind, fields.time),
    brotherhoodId,
    startDate: fields.date || '',
    endDate: fields.end_date && fields.end_date !== fields.date ? fields.end_date : '',
    time: fields.time || '',
    municipalityId: municipalityIdFor(fields.municipality, municipalities),
    placeText,
  }
}

// Valores iniciales de «Crear igualá o ensayo» (/panel/igualas-y-ensayos).
export function crewEventDefaults(contribution, { municipalities = [] } = {}) {
  const data = contributionData(contribution)
  const fields = data.fields
  const brotherhood = data.entity?.kind === 'brotherhood' ? data.entity : null
  const kindLabel = {
    iguala: 'Igualá', ensayo: 'Ensayo', muda: 'Mudá', retranqueo: 'Retranqueo', desarma: 'Desarmá',
    reunion_cuadrilla: 'Reunión de cuadrilla', acto_costalero: 'Acto costalero',
  }[fields.crew_kind] || 'Igualá'
  const step = TEXT(fields.step_text, 120) || (data.entity?.kind === 'step' ? data.entity.name : '')
  const owner = brotherhood?.name || ''
  const name = [kindLabel, step ? `del ${step.replace(/^(el|del)\s+/i, '')}` : '', owner ? `· ${owner}` : '']
    .filter(Boolean).join(' ').replace(/\s+·/, ' ·')
  const summary = [
    fields.foreman ? `Capataz: ${TEXT(fields.foreman, 120)}.` : '',
    TEXT(fields.details, 1500),
  ].filter(Boolean).join(' ')
  return {
    contributionId: contribution.id,
    name: name.slice(0, 160),
    eventType: fields.crew_kind || 'iguala',
    date: fields.date || '',
    time: fields.time || '',
    brotherhoodId: brotherhood?.id || '',
    municipalityId: municipalityIdFor(fields.municipality, municipalities),
    locationText: TEXT(fields.place, 160),
    summary,
  }
}

// Qué alta propone la bandeja al aceptar.
export function acceptanceTarget(contribution) {
  const data = contributionData(contribution)
  if (data.category === 'cultos') return { kind: 'agenda', label: 'Aceptar y crear el acto en la Agenda', href: `/panel/agenda/nuevo?aportacion=${contribution.id}` }
  if (data.category === 'igualas') return { kind: 'crew', label: 'Aceptar y crear la convocatoria', href: `/panel/igualas-y-ensayos?aportacion=${contribution.id}#crear` }
  return { kind: 'entity', label: 'Aceptar y vincular a la ficha', href: '' }
}

// Aportaciones parecidas dentro de la cola cargada: misma ficha y categoría,
// o mismo título normalizado. Devuelve Map id → ids parecidos.
export function contributionDuplicateGroups(contributions = []) {
  const groups = new Map()
  const keyOf = (item) => {
    const data = contributionData(item)
    const keys = []
    if (item.entity_id && data.category) keys.push(`e:${item.entity_id}:${data.category}:${data.fields?.date || ''}`)
    const title = normalizeName(item.title)
    if (title.length >= 8) keys.push(`t:${title}`)
    return keys
  }
  const buckets = new Map()
  for (const item of contributions) {
    for (const key of keyOf(item)) buckets.set(key, [...(buckets.get(key) || []), item.id])
  }
  for (const ids of buckets.values()) {
    if (ids.length < 2) continue
    for (const id of ids) groups.set(id, [...new Set([...(groups.get(id) || []), ...ids.filter((other) => other !== id)])])
  }
  return groups
}
