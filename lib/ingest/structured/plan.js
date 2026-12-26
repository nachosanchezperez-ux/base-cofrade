// HC-INGEST-01A · Planificador puro de la ingestión estructurada.
//
// Recibe el documento ya interpretado (contract.js), la resolución de entidades
// (calculada en el servidor con attachResolutionSuggestions, la misma que usa la
// ingestión asistida) y las filas existentes que pueden chocar. Devuelve:
//   * una vista previa por registro: entidades resueltas, duplicados, avisos y si
//     se incorpora por defecto;
//   * los registros del importador masivo gobernado (bulk_imports), siempre en
//     borrador: nada se publica solo.
//
// Reutiliza los constructores del alta rápida de la Agenda (quick-act-core) para
// salidas y cultos, de modo que una salida importada es idéntica a una creada a
// mano en el Panel.

import { quickCultPayloads, quickOutingPayload, slugify as quickSlugify } from '../../panel/quick-act-core.js'
import { CREW_EVENT_TYPE_LABELS } from '../../crew-events.js'
import { CONCERT_EVENT_TYPE_LABELS } from '../../concert-events.js'
import { normalizeName } from '../../integrity/model.js'
import { cleanText } from './contract.js'

export const REFERENCE_TYPES = Object.freeze({
  brotherhood: 'Hermandad',
  step: 'Paso',
  image: 'Titular',
  band: 'Banda',
  agent: 'Capataz',
  municipality: 'Localidad',
})

export function referenceKey(type, name, scopeKey = '') {
  const base = `${type}:${normalizeName(name)}`
  return scopeKey ? `${base}@${scopeKey}` : base
}

// ── Referencias ─────────────────────────────────────────────────────────────

// Todas las entidades que nombra el documento, sin repetir. Pasos y titulares se
// resuelven dentro de su Hermandad (contexto), como en la ingestión asistida.
export function collectReferences(records) {
  const references = new Map()
  const add = (type, name, scopeKey = '', hint = '') => {
    const clean = cleanText(name, 240)
    if (!clean) return ''
    const municipalityHint = cleanText(hint, 120)
    const key = referenceKey(type, clean, scopeKey) + (municipalityHint ? `|${normalizeName(municipalityHint)}` : '')
    if (!references.has(key)) references.set(key, { key, type, name: clean, scopeKey, municipalityHint })
    return key
  }

  const recordRefs = records.map((record) => {
    if (record.errors?.length && !record.kind) return {}
    // La localidad desambigua Hermandades homónimas («Trinidad», «Misericordia»).
    const brotherhood = add('brotherhood', record.brotherhood, '', record.municipality)
    const refs = {
      brotherhood,
      municipality: add('municipality', record.municipality),
      steps: (record.steps || []).map((name) => add('step', name, brotherhood)),
      images: (record.images || []).map((name) => add('image', name, brotherhood)),
      bands: (record.bands || []).map((name) => add('band', name)),
      band: add('band', record.band),
      foremen: (record.foremen || []).map((name) => add('agent', name)),
    }
    return refs
  })

  return { references: [...references.values()], recordRefs }
}

// Id elegido para una referencia: decisión del editor o, si no hay, la
// coincidencia automática segura.
export function chosenReference(key, resolutions, decisions = {}) {
  if (!key) return null
  const resolution = resolutions[key]
  if (!resolution) return null
  const decided = decisions.refs?.[key]
  if (decided !== undefined) {
    if (!decided) return null
    return resolution.candidates?.find((candidate) => candidate.id === decided) || null
  }
  // Sin decisión: solo la coincidencia que la resolución da por segura.
  if (resolution.defaultId) return resolution.candidates?.find((candidate) => candidate.id === resolution.defaultId) || null
  return null
}

function referenceProblem(key, resolutions, decisions, { required = true } = {}) {
  if (!key) return null
  const resolution = resolutions[key]
  const label = resolution ? `${REFERENCE_TYPES[resolution.type] || resolution.type} «${resolution.name}»` : 'Entidad'
  if (chosenReference(key, resolutions, decisions)) return null
  if (!resolution || !resolution.candidates?.length) {
    return { blocking: required, message: `${label}: no existe en Hilo Cofrade. Créala primero en el Panel (la ingestión no crea fichas).` }
  }
  const note = resolution.note ? ` ${resolution.note}` : ''
  return { blocking: required, message: `${label}: ${resolution.candidates.length > 1 ? 'varias coincidencias' : 'coincidencia por confirmar'}.${note} Elige la correcta.` }
}

// ── Duplicados ──────────────────────────────────────────────────────────────

const sameName = (left, right) => Boolean(left && right) && normalizeName(left) === normalizeName(right)

function overlapYears(a, b) {
  const aFrom = a.year_from ?? -Infinity
  const aTo = a.year_to ?? Infinity
  const bFrom = b.year_from ?? -Infinity
  const bTo = b.year_to ?? Infinity
  return aFrom <= bTo && bFrom <= aTo
}

function dupe(level, target, label, editorPath = '', time = '') {
  return { level, table: target.table, id: target.id, label, editorPath, ...(time ? { time } : {}) }
}

function crewDuplicates(record, ids, existing) {
  const found = []
  for (const event of existing.crewEvents || []) {
    if (event.brotherhood_entity_id !== ids.brotherhood || event.event_date !== record.date) continue
    if (event.status === 'archived') continue
    const steps = event.steps || []
    const sameType = event.event_type === record.subtype
    const stepOverlap = !ids.steps.length || !steps.length || ids.steps.some((id) => steps.includes(id))
    const label = `${event.name || 'Convocatoria'} · ${event.event_date}`
    const path = `/panel/igualas-y-ensayos/${event.entity_id}`
    if (sameType && stepOverlap) found.push(dupe('duplicate', { table: 'events', id: event.entity_id }, label, path, event.start_time))
    else found.push(dupe('possible', { table: 'events', id: event.entity_id }, `${label} (${sameType ? 'otro Paso' : CREW_EVENT_TYPE_LABELS[event.event_type] || event.event_type})`, path))
  }
  return found
}

function concertDuplicates(record, ids, existing, title) {
  const found = []
  const time = (value) => String(value || '').slice(0, 5)
  for (const event of existing.concerts || []) {
    if (event.event_date !== record.date || event.status === 'archived') continue
    const bandOverlap = ids.bands.length && (event.bands || []).some((id) => ids.bands.includes(id))
    const sameTime = !record.time || !event.start_time || time(event.start_time) === record.time
    const path = `/panel/conciertos/${event.entity_id}`
    const label = `${event.name || 'Concierto'} · ${event.event_date}${event.start_time ? ` ${time(event.start_time)}` : ''}`
    if (sameName(event.name, title) || (bandOverlap && sameTime)) found.push(dupe('duplicate', { table: 'events', id: event.entity_id }, label, path, event.start_time))
    // La misma banda en otro acto del día (otra hora) o dos actos a la misma hora en la localidad: solo aviso.
    else if (bandOverlap) found.push(dupe('possible', { table: 'events', id: event.entity_id }, `${label} (la misma banda, a otra hora)`, path))
    else if (ids.municipality && event.municipality_id === ids.municipality && record.time && time(event.start_time) === record.time) {
      found.push(dupe('possible', { table: 'events', id: event.entity_id }, `${label} (misma localidad, día y hora)`, path))
    }
  }
  return found
}

function outingDuplicates(record, ids, existing, title) {
  const found = []
  for (const outing of existing.outings || []) {
    if (outing.outing_date !== record.date || outing.status === 'archived') continue
    const path = outing.character === 'extraordinary' ? `/panel/extraordinarias/${outing.id}/general` : (outing.brotherhood_entity_id ? `/panel/hermandades/${outing.brotherhood_entity_id}/salidas` : '/panel/agenda')
    const label = `${outing.title || outing.outing_type} · ${outing.outing_date}`
    if (ids.brotherhood) {
      if (outing.brotherhood_entity_id !== ids.brotherhood) continue
      // Misma regla que el alta rápida y que agenda.duplicate-outing.
      if (sameName(outing.outing_type, record.outingType)) found.push(dupe('duplicate', { table: 'outings', id: outing.id }, label, path, outing.departure_time))
      else found.push(dupe('possible', { table: 'outings', id: outing.id }, `${label} (otro tipo: ${outing.outing_type})`, path))
    } else if (!outing.brotherhood_entity_id && sameName(outing.title, title) && outing.municipality_id === ids.municipality) {
      found.push(dupe('duplicate', { table: 'outings', id: outing.id }, label, path))
    }
  }
  return found
}

// Culto: se reutiliza el culto del mismo tipo de la Hermandad (como el alta
// rápida) y solo se añade la edición con fecha si no existe ya.
function matchingCult(record, ids, existing, title) {
  const candidates = (existing.cults || []).filter((cult) => cult.status !== 'archived' && (ids.brotherhood
    ? cult.brotherhood_entity_id === ids.brotherhood
    : !cult.brotherhood_entity_id && cult.municipality_id === ids.municipality && sameName(cult.title, title)))
  const byType = candidates.filter((cult) => sameName(cult.cult_type, record.cultType))
  if (!byType.length) return null
  // Con titular indicado, mejor el culto de esa imagen.
  return byType.find((cult) => ids.images.length && ids.images.includes(cult.image_entity_id))
    || byType.find((cult) => !cult.image_entity_id)
    || byType.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))[0]
}

function cultDuplicates(record, ids, existing, cult) {
  const found = []
  const path = ids.brotherhood ? `/panel/hermandades/${ids.brotherhood}/cultos` : ''
  const sameTypeCults = (existing.cults || []).filter((item) => (ids.brotherhood ? item.brotherhood_entity_id === ids.brotherhood : item.id === cult?.id) && sameName(item.cult_type, record.cultType))
  const cultIds = new Set(sameTypeCults.map((item) => item.id))
  for (const occurrence of existing.occurrences || []) {
    if (!cultIds.has(occurrence.cult_id) || occurrence.status === 'archived') continue
    const end = occurrence.end_date || occurrence.start_date
    const recordEnd = record.endDate || record.startDate
    if (occurrence.start_date <= recordEnd && record.startDate <= end) {
      found.push(dupe('duplicate', { table: 'cult_occurrences', id: occurrence.id }, `${record.cultType} · ${occurrence.start_date}${occurrence.end_date ? ` → ${occurrence.end_date}` : ''}`, path))
    }
  }
  for (const item of sameTypeCults) {
    if (item.cult_date && item.cult_date === record.startDate) {
      found.push(dupe('duplicate', { table: 'cults', id: item.id }, `${item.title} · ${item.cult_date}`, path))
    }
  }
  return found
}

function musicDuplicates(record, ids, existing) {
  const found = []
  const warnings = []
  const proposed = { year_from: record.yearFrom, year_to: record.yearTo }
  for (const period of existing.periods || []) {
    if (period.brotherhood_entity_id !== ids.brotherhood || period.status === 'archived') continue
    const path = period.band_entity_id ? `/panel/bandas/${period.band_entity_id}/acompanamientos` : `/panel/hermandades/${ids.brotherhood}`
    const samePlace = ids.steps.length && period.step_entity_id
      ? ids.steps.includes(period.step_entity_id)
      : sameName(period.position, record.position)
    const label = `${period.public_band_name || 'Banda'} · ${period.position} · ${period.year_from ?? '¿?'}–${period.year_to ?? ''}`
    if (period.band_entity_id === ids.band) {
      if ((samePlace || !ids.steps.length) && overlapYears(period, proposed)) found.push(dupe('duplicate', { table: 'music_accompaniment_periods', id: period.id }, label, path))
      continue
    }
    // Otra banda en el mismo sitio sin cierre anterior al cambio: se avisa, no se toca.
    if (samePlace && (period.year_to == null || period.year_to >= record.yearFrom) && (period.year_from == null || period.year_from < record.yearFrom)) {
      warnings.push({ message: `Sigue abierto el acompañamiento anterior (${label}). Ciérralo con año final ${record.yearFrom - 1} en su ficha si el cambio se confirma.`, editorPath: path })
    }
  }
  return { found, warnings }
}

// ── Pendientes de otros orígenes ────────────────────────────────────────────
// La misma convocatoria ya espera revisión en Ingesta (vigía, Work, ChatGPT…), en
// un lote sin aplicar o en Colabora. Solo avisa: decide el editor.
function pendingMatches(record, ids, pending = []) {
  const date = record.date || record.startDate
  const end = record.endDate || date
  const type = normalizeName(record.subtype || record.cultType || record.outingType)
  if (!date) return []
  return pending.filter((act) => {
    if (act.kind !== record.kind || act.date > end || date > (act.end || act.date)) return false
    const sameOwner = ids.brotherhood ? act.brotherhood === ids.brotherhood : (act.bands || []).some((id) => ids.bands.includes(id))
    if (!sameOwner) return false
    if (record.kind !== 'concierto' && type && act.type && normalizeName(act.type) !== type) return false
    return !ids.steps.length || !act.steps?.length || act.steps.some((id) => ids.steps.includes(id))
  }).map((act) => ({ level: 'possible', pending: true, table: 'pendiente', id: act.href, label: act.label, editorPath: act.href }))
}

// Clave para detectar el mismo acto repetido dentro del propio documento.
function internalKey(record, ids) {
  if (record.kind === 'iguala') return `crew|${ids.brotherhood}|${record.date}|${record.subtype}|${[...ids.steps].sort().join(',')}`
  if (record.kind === 'concierto') return `concert|${record.date}|${record.time}|${[...ids.bands].sort().join(',') || normalizeName(record.title)}`
  if (record.kind === 'procesion') return `outing|${ids.brotherhood || normalizeName(record.title)}|${record.date}|${normalizeName(record.outingType)}`
  if (record.kind === 'culto') return `cult|${ids.brotherhood || normalizeName(record.title)}|${normalizeName(record.cultType)}|${record.startDate}`
  if (record.kind === 'cambio_musical') return `music|${ids.brotherhood}|${ids.band}|${ids.steps[0] || normalizeName(record.position)}|${record.yearFrom}`
  return ''
}

// ── Vista previa ────────────────────────────────────────────────────────────

function idsFor(refs, resolutions, decisions) {
  const pick = (key) => chosenReference(key, resolutions, decisions)?.id || null
  return {
    brotherhood: pick(refs.brotherhood),
    municipality: pick(refs.municipality),
    steps: (refs.steps || []).map(pick).filter(Boolean),
    images: (refs.images || []).map(pick).filter(Boolean),
    bands: (refs.bands || []).map(pick).filter(Boolean),
    band: pick(refs.band),
    foremen: (refs.foremen || []).map(pick).filter(Boolean),
  }
}

function nameOf(key, resolutions, decisions, fallback = '') {
  return chosenReference(key, resolutions, decisions)?.name || resolutions[key]?.name || fallback
}

export function recordTitle(record, refs, resolutions, decisions) {
  const brotherhood = refs.brotherhood ? nameOf(refs.brotherhood, resolutions, decisions, record.brotherhood) : ''
  if (record.kind === 'iguala') {
    const step = refs.steps?.[0] ? nameOf(refs.steps[0], resolutions, decisions) : ''
    // Un Paso con nombre genérico («Paso de palio») necesita la Hermandad al lado.
    const subject = step && step.length < 25 && brotherhood ? `${step} · ${brotherhood}` : (step || brotherhood)
    return record.title || `${CREW_EVENT_TYPE_LABELS[record.subtype] || 'Convocatoria'} · ${subject}`
  }
  if (record.kind === 'concierto') {
    const bands = (refs.bands || []).map((key) => nameOf(key, resolutions, decisions)).filter(Boolean)
    return record.title || `${CONCERT_EVENT_TYPE_LABELS[record.subtype] || 'Concierto'} · ${bands.join(' y ')}`
  }
  if (record.kind === 'procesion') return record.title || [record.outingType, brotherhood].filter(Boolean).join(' · ')
  if (record.kind === 'culto') return record.title || [record.cultType, brotherhood].filter(Boolean).join(' · ')
  if (record.kind === 'cambio_musical') return `${nameOf(refs.band, resolutions, decisions, record.band)} · ${brotherhood} · desde ${record.yearFrom || '¿?'}`
  return 'Registro'
}

function recordDate(record) {
  return record.date || record.startDate || (record.yearFrom ? String(record.yearFrom) : '')
}

/**
 * @param {object} input
 * @param {object} input.parsed       salida de parseStructuredIngest
 * @param {object} input.resolutions  { [referenceKey]: { type, name, state, candidates[], defaultId? } }
 * @param {object} input.existing     filas existentes (crewEvents, concerts, outings, cults, occurrences, periods)
 * @param {object} [input.decisions]  { include: { [index]: bool }, refs: { [key]: id|'' } }
 */
export function buildStructuredPreview({ parsed, resolutions = {}, existing = {}, decisions = {}, today = '' }) {
  const { references, recordRefs } = collectReferences(parsed.records || [])
  const seen = new Map()
  const items = (parsed.records || []).map((record, index) => {
    const refs = recordRefs[index] || {}
    const ids = idsFor(refs, resolutions, decisions)
    const blocking = [...(record.errors || [])]
    const warnings = [...(record.warnings || []).map((message) => ({ message }))]
    const problems = []
    const want = (key, required) => {
      const problem = referenceProblem(key, resolutions, decisions, { required })
      if (problem) problems.push(problem)
    }

    if (record.kind) {
      const needsBrotherhood = ['iguala', 'cambio_musical'].includes(record.kind) || (record.brotherhood && ['culto', 'procesion'].includes(record.kind))
      if (refs.brotherhood) want(refs.brotherhood, needsBrotherhood)
      if (refs.municipality) want(refs.municipality, !record.brotherhood)
      for (const key of refs.steps || []) want(key, record.kind === 'cambio_musical')
      for (const key of refs.images || []) want(key, false)
      for (const key of refs.bands || []) want(key, true)
      if (refs.band) want(refs.band, true)
      for (const key of refs.foremen || []) want(key, false)
    }
    for (const problem of problems) (problem.blocking ? blocking : warnings).push(problem.blocking ? problem.message : { message: `${problem.message} No se vinculará.` })

    const title = recordTitle(record, refs, resolutions, decisions)
    let duplicates = []
    let cult = null
    if (!blocking.length) {
      if (record.kind === 'iguala') duplicates = crewDuplicates(record, ids, existing)
      if (record.kind === 'concierto') duplicates = concertDuplicates(record, ids, existing, title)
      if (record.kind === 'procesion') duplicates = outingDuplicates(record, ids, existing, title)
      if (record.kind === 'culto') {
        cult = matchingCult(record, ids, existing, title)
        duplicates = cultDuplicates(record, ids, existing, cult)
      }
      if (record.kind === 'cambio_musical') {
        const music = musicDuplicates(record, ids, existing)
        duplicates = music.found
        warnings.push(...music.warnings)
      }
      duplicates.push(...pendingMatches(record, ids, existing.pending))
      const key = internalKey(record, ids)
      if (key && seen.has(key)) duplicates.push({ level: 'duplicate', table: 'documento', id: '', label: `Repite el registro n.º ${seen.get(key) + 1} de este documento`, editorPath: '' })
      else if (key) seen.set(key, index)
    }

    const date = recordDate(record)
    if (today && date && /^\d{4}-\d{2}-\d{2}$/.test(date) && (record.endDate || record.returnDate || date) < today) {
      warnings.push({ message: 'La fecha ya ha pasado: se guardará como histórico, no saldrá en la Agenda de próximos actos.' })
    }

    const hasDuplicate = duplicates.some((item) => item.level === 'duplicate')
    const defaultInclude = !blocking.length && !hasDuplicate
    const included = blocking.length ? false : (decisions.include?.[index] ?? defaultInclude)
    const pickName = (key) => chosenReference(key, resolutions, decisions)?.name || ''
    return {
      index,
      kind: record.kind,
      title,
      date,
      record,
      refs,
      ids,
      names: {
        brotherhood: pickName(refs.brotherhood),
        municipality: pickName(refs.municipality),
        steps: (refs.steps || []).map(pickName).filter(Boolean),
        bands: (refs.bands || []).map(pickName).filter(Boolean),
        band: pickName(refs.band),
      },
      cultId: cult?.id || null,
      blocking,
      warnings,
      duplicates,
      status: blocking.length ? 'blocked' : hasDuplicate ? 'duplicate' : duplicates.length ? 'possible' : 'ready',
      defaultInclude,
      included,
    }
  })

  const counts = { total: items.length, ready: 0, possible: 0, duplicate: 0, blocked: 0, included: 0 }
  for (const item of items) {
    counts[item.status] += 1
    if (item.included) counts.included += 1
  }
  return { references, items, counts }
}

// ── Registros del lote gobernado ────────────────────────────────────────────

function uniqueSlug(base, taken) {
  const root = quickSlugify(base) || 'acto'
  for (let index = 1; index <= 99; index += 1) {
    const candidate = index === 1 ? root : `${root}-${index}`
    if (!taken.has(candidate)) {
      taken.add(candidate)
      return candidate
    }
  }
  throw new Error(`No se pudo generar una dirección única para «${base}».`)
}

function sourceLink(url, target, note) {
  return {
    table: 'source_links',
    operation: 'insert',
    data: { ...target, scope: 'structured_ingestion', notes: cleanText(note, 700) || 'Ingestión estructurada HC-INGEST-01A.' },
    refs: { source_id: { table: 'sources', match: { url }, column: 'id' } },
  }
}

function sourceRecord(url, document, sourceTitles) {
  const isDocumentSource = url === document.source.url
  return {
    table: 'sources',
    operation: 'insert',
    data: {
      name: cleanText(isDocumentSource ? document.source.title : '', 500) || sourceTitles.get(url) || url,
      url,
      source_type: isDocumentSource ? document.source.type : 'Prensa cofrade',
      author_or_publisher: (isDocumentSource && document.source.publisher) || null,
      publication_date: (isDocumentSource && document.source.publicationDate) || null,
      accessed_at: null,
      notes: `Fuente aportada mediante ingestión estructurada HC-INGEST-01A (${document.origin}); revisión editorial obligatoria.`,
    },
  }
}

function evidenceNote(record) {
  return [record.evidence && `Evidencia: «${record.evidence}»`, record.notes].filter(Boolean).join(' · ')
}

/**
 * Convierte los registros incluidos en filas del importador gobernado.
 * newId: () => uuid  ·  existing.entitySlugs / existing.outingSlugs: Set de slugs ocupados.
 */
export function buildStructuredBulkRecords(preview, { document, existing = {}, newId, today, seasonYear, accessedAt }) {
  if (typeof newId !== 'function') throw new Error('Falta el generador de identificadores.')
  const entitySlugs = new Set(existing.entitySlugs || [])
  const outingSlugs = new Set(existing.outingSlugs || [])
  const brotherhoodMunicipality = existing.brotherhoodMunicipality || {}
  const records = []
  const links = []
  const planned = []
  const sources = new Set()

  for (const item of preview.items) {
    if (!item.included || item.blocking.length) continue
    const { record, ids } = item
    const note = evidenceNote(record)
    const brotherhoodName = item.names?.brotherhood || ''
    const municipalityId = ids.municipality || brotherhoodMunicipality[ids.brotherhood] || null
    sources.add(record.sourceUrl)
    const entry = { index: item.index, kind: item.kind, title: item.title, rows: {} }

    if (item.kind === 'iguala' || item.kind === 'concierto') {
      const id = newId()
      const isCrew = item.kind === 'iguala'
      const date = record.date
      const slug = uniqueSlug(`${isCrew ? record.subtype : item.title}-${isCrew ? (item.names?.steps?.[0] || brotherhoodName) : ''}-${date}`, entitySlugs)
      records.push({ table: 'entities', operation: 'insert', data: { id, entity_type: 'event', name: item.title, slug, summary: record.description || null, status: 'draft' } })
      records.push({
        table: 'events',
        operation: 'insert',
        data: {
          entity_id: id,
          event_category: isCrew ? 'crew_call' : 'concert',
          event_type: record.subtype,
          event_date: date,
          start_time: record.time || null,
          time_text: record.timeText || null,
          brotherhood_entity_id: ids.brotherhood || null,
          municipality_id: municipalityId,
          location_text: record.place || null,
          ...(isCrew ? { requirements: record.requirements || null, public_notes: record.notes || null } : { description: record.description || null }),
          event_status: 'announced',
        },
      })
      if (isCrew) {
        ids.steps.forEach((stepId, order) => records.push({ table: 'crew_event_steps', operation: 'insert', data: { id: newId(), event_entity_id: id, step_entity_id: stepId, is_primary: order === 0, sort_order: order, status: 'draft' } }))
        ids.foremen.forEach((agentId, order) => records.push({ table: 'crew_event_agents', operation: 'insert', data: { id: newId(), event_entity_id: id, agent_entity_id: agentId, role_name: 'Capataz', is_primary: order === 0, sort_order: order, status: 'draft' } }))
      } else {
        ids.bands.forEach((bandId, order) => records.push({ table: 'concert_event_bands', operation: 'insert', data: { id: newId(), event_entity_id: id, band_entity_id: bandId, is_primary: order === 0, sort_order: order, status: 'draft' } }))
      }
      links.push(sourceLink(record.sourceUrl, { entity_id: id }, note))
      entry.rows = { eventId: id, slug, editorPath: isCrew ? `/panel/igualas-y-ensayos/${id}` : `/panel/conciertos/${id}` }
    }

    if (item.kind === 'procesion') {
      const id = newId()
      const act = {
        type: { label: record.outingType, outingType: record.outingType, character: record.character },
        brotherhoodId: ids.brotherhood || '',
        title: record.title,
        startDate: record.date,
        endDate: record.returnDate || '',
        startTime: record.time || '',
        municipalityId: municipalityId || '',
        placeId: '',
        placeText: record.place || '',
        description: record.description || '',
        publish: false,
      }
      const slug = uniqueSlug(`${item.title}-${record.date.slice(0, 4)}`, outingSlugs)
      const payload = quickOutingPayload(act, { brotherhoodName, slug })
      records.push({
        table: 'outings',
        operation: 'insert',
        data: {
          id,
          ...payload,
          title: item.title,
          return_time: record.returnTime || null,
          route_summary: record.route || null,
          public_notes: record.notes || null,
          image_text: record.images?.length ? record.images.join(' · ') : null,
          status: 'draft',
        },
      })
      ids.images.forEach((imageId) => records.push({ table: 'outing_entities', operation: 'insert', data: { id: newId(), outing_id: id, entity_id: imageId, role: 'processional_image' } }))
      ids.steps.forEach((stepId) => records.push({ table: 'outing_entities', operation: 'insert', data: { id: newId(), outing_id: id, entity_id: stepId, role: 'processional_step' } }))
      links.push(sourceLink(record.sourceUrl, { outing_id: id }, note))
      entry.rows = { outingId: id, slug, editorPath: payload.character === 'extraordinary' ? `/panel/extraordinarias/${id}/general` : (ids.brotherhood ? `/panel/hermandades/${ids.brotherhood}/salidas` : '/panel/agenda') }
    }

    if (item.kind === 'culto') {
      const act = {
        type: { label: record.cultType, cultType: record.cultType },
        brotherhoodId: ids.brotherhood || '',
        title: record.title,
        startDate: record.startDate,
        endDate: record.endDate || '',
        startTime: record.time || '',
        timeText: record.timeText || '',
        municipalityId: municipalityId || '',
        placeId: '',
        placeText: record.place || '',
        description: record.description || '',
        publish: false,
      }
      const payloads = quickCultPayloads(act, { brotherhoodName, existingCultId: item.cultId || '' })
      let cultId = item.cultId
      if (!cultId) {
        cultId = newId()
        records.push({
          table: 'cults',
          operation: 'insert',
          // Igual que el alta rápida: el culto es el «tipo» recurrente de la Hermandad
          // y la fecha vive en la edición (cult_occurrences).
          data: { id: cultId, ...payloads.cult, image_entity_id: ids.images[0] || null, status: 'draft' },
        })
        ids.images.forEach((imageId) => records.push({ table: 'cult_entities', operation: 'insert', data: { id: newId(), cult_id: cultId, entity_id: imageId, role: 'honoree' } }))
      }
      const occurrenceId = newId()
      records.push({ table: 'cult_occurrences', operation: 'insert', data: { id: occurrenceId, cult_id: cultId, ...payloads.occurrence, status: 'draft' } })
      payloads.days.forEach((day) => records.push({ table: 'cult_occurrence_days', operation: 'insert', data: { id: newId(), cult_occurrence_id: occurrenceId, ...day } }))
      links.push(sourceLink(record.sourceUrl, { cult_occurrence_id: occurrenceId }, note))
      entry.rows = { cultId, occurrenceId, reusedCult: Boolean(item.cultId), editorPath: ids.brotherhood ? `/panel/hermandades/${ids.brotherhood}/cultos` : '/panel/agenda' }
    }

    if (item.kind === 'cambio_musical') {
      const id = newId()
      const current = record.yearFrom <= seasonYear && (record.yearTo == null || record.yearTo >= seasonYear)
      records.push({
        table: 'music_accompaniment_periods',
        operation: 'insert',
        data: {
          id,
          brotherhood_entity_id: ids.brotherhood,
          band_entity_id: ids.band,
          step_entity_id: ids.steps[0] || null,
          position: record.position,
          outing_type: record.outingType || null,
          year_from: record.yearFrom,
          year_to: record.yearTo,
          is_current: current,
          notes: [record.previousBand && `Sustituye a ${record.previousBand}.`, record.notes].filter(Boolean).join(' ') || null,
          status: 'draft',
        },
      })
      links.push(sourceLink(record.sourceUrl, { music_accompaniment_period_id: id }, note))
      entry.rows = { periodId: id, editorPath: `/panel/bandas/${ids.band}/acompanamientos` }
    }

    planned.push(entry)
  }

  const sourceTitles = new Map()
  const sourceRows = [...sources].map((url) => sourceRecord(url, document, sourceTitles))
  if (accessedAt) for (const row of sourceRows) row.data.accessed_at = accessedAt
  return { records: [...sourceRows, ...records, ...links], planned, today }
}
