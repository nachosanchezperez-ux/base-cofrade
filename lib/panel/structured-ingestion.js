import 'server-only'

// HC-INGEST-01A · Servidor de la ingestión estructurada (sin IA de pago).
//
// No hay ninguna llamada a OPENAI_API_KEY ni a otro servicio externo: todo lo
// que se hace aquí son lecturas de Supabase con la sesión del editor.
//   1. resolveStructuredReferences → reutiliza attachResolutionSuggestions (la
//      misma resolución de la ingestión asistida) y la afina por contexto.
//   2. loadStructuredExisting       → filas que pueden ser duplicados.
//   3. loadCertifierBaseSnapshot    → contexto para el certificador editorial.
//   4. computeStructuredReview      → vista previa + certificación + registros.

import { randomUUID } from 'node:crypto'
import { attachResolutionSuggestions, normalizeComparableName } from '@/lib/panel/assisted-ingestion'
import { selectAllRows, selectRowsByIds } from '@/lib/supabase/query-all'
import { CERTIFIER_TABLES } from '@/lib/integrity/certifier/tables'
import { madridToday, musicSeasonYear } from '@/lib/integrity/model'
import { buildStructuredBulkRecords, buildStructuredPreview, collectReferences } from '@/lib/ingest/structured/plan'
import { certifyStructuredPlan } from '@/lib/ingest/structured/certify'
import { loadPendingActs } from '@/lib/panel/pending-acts'

const ENTITY_TYPES = new Set(['brotherhood', 'step', 'image', 'band', 'agent'])
const STOPWORDS = new Set(['de', 'del', 'la', 'el', 'las', 'los', 'y', 'paso', 'nuestra', 'nuestro', 'senora', 'senor', 'santisimo', 'santisima', 'maria'])

function rowsOf(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

function tokens(value) {
  return normalizeComparableName(value).split(' ').filter((token) => token && !STOPWORDS.has(token))
}

function candidateOf(row, extra = {}) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug || '',
    status: row.status || '',
    match_score: extra.match_score ?? row.match_score ?? 1,
    matched_by: extra.matched_by ?? row.matched_by ?? 'canonical',
    matched_name: extra.matched_name ?? row.matched_name ?? row.name,
    context_match: Boolean(extra.context_match ?? row.context_match),
  }
}

function fromAssisted(reference, resolution) {
  const candidates = (resolution?.candidates || []).map((candidate) => candidateOf(candidate))
  const choice = String(resolution?.default_choice || '')
  return {
    key: reference.key,
    type: reference.type,
    name: reference.name,
    scopeKey: reference.scopeKey,
    state: resolution?.state || 'new',
    candidates,
    defaultId: choice.startsWith('existing:') ? choice.slice(9) : '',
  }
}

async function resolveWithAssisted(supabase, references, targetEntityId = null) {
  if (!references.length) return {}
  const analysis = {
    entities: references.map((reference) => ({
      local_id: reference.key,
      entity_type: reference.type,
      name: reference.name,
      summary: null,
      attributes: [],
      evidence: '',
      confidence: 1,
    })),
    relations: [],
  }
  const resolved = await attachResolutionSuggestions(supabase, analysis, targetEntityId ? { targetEntityId } : {})
  const byKey = {}
  for (const entity of resolved.entities) {
    const reference = references.find((item) => item.key === entity.local_id)
    if (reference) byKey[reference.key] = fromAssisted(reference, entity.resolution)
  }
  return byKey
}

async function resolveMunicipalities(supabase, references) {
  if (!references.length) return {}
  const rows = rowsOf(await supabase.from('municipalities').select('id, name, slug, province'), 'No se pudieron cargar las localidades')
  const output = {}
  for (const reference of references) {
    const wanted = normalizeComparableName(reference.name)
    const exact = rows.filter((row) => normalizeComparableName(row.name) === wanted)
    const candidates = (exact.length ? exact : rows.filter((row) => {
      const name = normalizeComparableName(row.name)
      return wanted.length > 3 && (name.startsWith(`${wanted} `) || wanted.startsWith(`${name} `))
    })).map((row) => candidateOf({ ...row, status: row.province || '' }, { matched_by: 'municipalities.name' }))
    // Ante homónimas (p. ej. en dos provincias), se prefiere Sevilla solo si es la única de Sevilla.
    const sevilla = candidates.filter((candidate) => candidate.status === 'Sevilla')
    const defaultId = exact.length === 1 ? candidates[0].id : (exact.length > 1 && sevilla.length === 1 ? sevilla[0].id : '')
    output[reference.key] = {
      key: reference.key,
      type: 'municipality',
      name: reference.name,
      scopeKey: '',
      state: exact.length === 1 ? 'exact' : candidates.length > 1 ? 'ambiguous' : candidates.length ? 'potential' : 'new',
      candidates,
      defaultId,
    }
  }
  return output
}

// La localidad confirma o descarta la Hermandad: «Silencio» de La Línea no es
// «El Silencio» de Sevilla, y «Trinidad» se decide por su municipio.
async function checkBrotherhoodsByMunicipality(supabase, resolutions, references) {
  const pending = references.filter((reference) => reference.type === 'brotherhood' && reference.municipalityHint && resolutions[reference.key]?.candidates?.length)
  if (!pending.length) return
  const municipalityRows = rowsOf(await supabase.from('municipalities').select('id, name'), 'No se pudieron cargar las localidades')
  const ids = [...new Set(pending.flatMap((reference) => resolutions[reference.key].candidates.map((candidate) => candidate.id)))]
  const brotherhoods = rowsOf(await selectRowsByIds(ids, (batch) => supabase.from('brotherhoods').select('entity_id, municipality_id').in('entity_id', batch)), 'No se pudo comprobar la localidad de las Hermandades')
  const municipalityOf = new Map(brotherhoods.map((row) => [row.entity_id, row.municipality_id]))
  const municipalityName = new Map(municipalityRows.map((row) => [row.id, row.name]))
  for (const reference of pending) {
    const wanted = municipalityRows.filter((row) => normalizeComparableName(row.name) === normalizeComparableName(reference.municipalityHint)).map((row) => row.id)
    const resolution = resolutions[reference.key]
    if (resolution.defaultId) {
      const actual = municipalityOf.get(resolution.defaultId)
      if (!wanted.length || (actual && !wanted.includes(actual))) {
        resolution.defaultId = ''
        resolution.state = 'mismatch'
        resolution.note = wanted.length
          ? `La coincidencia es de ${municipalityName.get(actual) || 'otra localidad'}, no de ${reference.municipalityHint}.`
          : `${reference.municipalityHint} no está en Hilo Cofrade: no se da por buena una Hermandad de otra localidad.`
      }
      continue
    }
    const inPlace = resolution.candidates.filter((candidate) => wanted.includes(municipalityOf.get(candidate.id)))
    if (inPlace.length === 1) {
      resolution.defaultId = inPlace[0].id
      resolution.state = 'contextual'
      resolution.note = `Elegida por su localidad (${reference.municipalityHint}).`
    }
  }
}

const GENERIC_BROTHERHOOD_TOKENS = new Set([
  'hermandad', 'cofradia', 'archicofradia', 'real', 'ilustre', 'antigua', 'primitiva', 'fervorosa', 'venerable',
  'pontificia', 'sacramental', 'nazarenos', 'penitencia', 'e', 'asociacion', 'fieles', 'agrupacion', 'parroquial',
  'muy', 'humilde', 'nuestra', 'nuestro', 'senora', 'senor', 'santisimo', 'santisima', 'maria', 'jesus', 'padre',
])

function distinctive(value, extra = new Set()) {
  return new Set(tokens(value).filter((token) => !GENERIC_BROTHERHOOD_TOKENS.has(token) && !extra.has(token)))
}

// Sin coincidencia segura, la Hermandad se busca entre las de su localidad por
// las palabras que la distinguen («Montemayor», «Expiración»). Solo se propone
// sola cuando una única Hermandad del municipio reúne más palabras que las demás.
async function findBrotherhoodsInMunicipality(supabase, resolutions, references) {
  const pending = references.filter((reference) => reference.type === 'brotherhood' && reference.municipalityHint
    && !resolutions[reference.key]?.defaultId && resolutions[reference.key]?.state !== 'mismatch')
  if (!pending.length) return
  const municipalityRows = rowsOf(await supabase.from('municipalities').select('id, name'), 'No se pudieron cargar las localidades')
  for (const reference of pending) {
    const wanted = municipalityRows.filter((row) => normalizeComparableName(row.name) === normalizeComparableName(reference.municipalityHint))
    if (wanted.length !== 1) continue
    const locals = rowsOf(await supabase.from('brotherhoods').select('entity_id, popular_name, official_name').eq('municipality_id', wanted[0].id), 'No se pudieron cargar las Hermandades de la localidad')
    if (!locals.length) continue
    const entities = rowsOf(await selectRowsByIds(locals.map((row) => row.entity_id), (batch) => supabase.from('entities').select('id, name, slug, status').in('id', batch).neq('status', 'archived')), 'No se pudieron cargar las Hermandades de la localidad')
    const placeTokens = new Set(tokens(wanted[0].name))
    const proposed = distinctive(reference.name, placeTokens)
    if (!proposed.size) continue
    const byId = new Map(locals.map((row) => [row.entity_id, row]))
    const scored = entities.map((entity) => {
      const row = byId.get(entity.id) || {}
      const have = new Set([...distinctive(entity.name), ...distinctive(row.popular_name), ...distinctive(row.official_name)])
      const score = [...proposed].filter((token) => have.has(token)).length
      return { entity, score }
    }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score)
    if (!scored.length) continue
    const resolution = resolutions[reference.key] || { key: reference.key, type: 'brotherhood', name: reference.name, scopeKey: '', candidates: [] }
    const merged = new Map(resolution.candidates.map((candidate) => [candidate.id, candidate]))
    for (const item of scored.slice(0, 6)) {
      merged.set(item.entity.id, candidateOf(item.entity, { match_score: Number((item.score / proposed.size).toFixed(2)), matched_by: `Hermandades de ${wanted[0].name}`, context_match: true }))
    }
    resolution.candidates = [...merged.values()]
    const [best, second] = scored
    const clearWinner = best.score > (second?.score || 0) && (best.score >= 2 || proposed.size === 1)
    if (clearWinner) {
      resolution.defaultId = best.entity.id
      resolution.state = 'contextual'
      resolution.note = `Única Hermandad de ${wanted[0].name} que coincide con «${[...proposed].join(' ')}».`
    } else {
      resolution.state = resolution.candidates.length > 1 ? 'ambiguous' : 'potential'
    }
    resolutions[reference.key] = resolution
  }
}

// Pasos y titulares: «Paso de palio» o «la Virgen del Pilar» se buscan entre los
// de la propia Hermandad cuando la resolución general no da una coincidencia segura.
async function refineWithinBrotherhood(supabase, resolutions, references, brotherhoodId) {
  const scoped = references.filter((reference) => ['step', 'image'].includes(reference.type) && !resolutions[reference.key]?.defaultId)
  if (!scoped.length || !brotherhoodId) return
  const [stepLinks, imageLinks] = await Promise.all([
    supabase.from('brotherhood_steps').select('step_entity_id, status, date_to').eq('brotherhood_entity_id', brotherhoodId),
    supabase.from('brotherhood_images').select('image_entity_id, status, date_to').eq('brotherhood_entity_id', brotherhoodId),
  ])
  const ids = {
    step: rowsOf(stepLinks, 'No se pudieron cargar los Pasos de la Hermandad').filter((row) => row.status !== 'archived' && !row.date_to).map((row) => row.step_entity_id),
    image: rowsOf(imageLinks, 'No se pudieron cargar los titulares de la Hermandad').filter((row) => row.status !== 'archived' && !row.date_to).map((row) => row.image_entity_id),
  }
  const all = [...new Set([...ids.step, ...ids.image])]
  if (!all.length) return
  const entities = rowsOf(await selectRowsByIds(all, (batch) => supabase.from('entities').select('id, name, slug, status, entity_type').in('id', batch)), 'No se pudieron cargar los Pasos y titulares')
  for (const reference of scoped) {
    const wanted = tokens(reference.name)
    if (!wanted.length) continue
    const pool = entities.filter((entity) => entity.entity_type === reference.type && ids[reference.type].includes(entity.id) && entity.status !== 'archived')
    const matches = pool.filter((entity) => {
      const have = new Set(tokens(entity.name))
      return wanted.every((token) => have.has(token))
    })
    if (!matches.length) continue
    const resolution = resolutions[reference.key] || { key: reference.key, type: reference.type, name: reference.name, scopeKey: reference.scopeKey, candidates: [] }
    const merged = new Map(resolution.candidates.map((candidate) => [candidate.id, candidate]))
    for (const match of matches) merged.set(match.id, candidateOf(match, { match_score: 0.9, matched_by: 'contexto de la Hermandad', context_match: true }))
    resolution.candidates = [...merged.values()].sort((a, b) => Number(b.context_match) - Number(a.context_match) || b.match_score - a.match_score)
    if (matches.length === 1) {
      resolution.defaultId = matches[0].id
      resolution.state = 'contextual'
      resolution.note = 'Único de la Hermandad que coincide con el nombre indicado.'
    } else {
      resolution.state = 'ambiguous'
    }
    resolutions[reference.key] = resolution
  }
}

export async function resolveStructuredReferences(supabase, records) {
  const { references } = collectReferences(records)
  const resolutions = {}
  const global = references.filter((reference) => ENTITY_TYPES.has(reference.type) && !reference.scopeKey)
  // Una llamada por tipo: cada una lee su tipo completo, paginado.
  for (const type of ['brotherhood', 'band', 'agent', 'step', 'image']) {
    const list = global.filter((reference) => reference.type === type)
    Object.assign(resolutions, await resolveWithAssisted(supabase, list))
  }
  Object.assign(resolutions, await resolveMunicipalities(supabase, references.filter((reference) => reference.type === 'municipality')))
  await checkBrotherhoodsByMunicipality(supabase, resolutions, references)
  await findBrotherhoodsInMunicipality(supabase, resolutions, references)

  // Pasos y titulares, dentro de su Hermandad (contexto relacional).
  const byScope = new Map()
  for (const reference of references.filter((item) => item.scopeKey)) {
    const list = byScope.get(reference.scopeKey) || []
    list.push(reference)
    byScope.set(reference.scopeKey, list)
  }
  for (const [scopeKey, list] of byScope) {
    const brotherhoodId = resolutions[scopeKey]?.defaultId || null
    for (const type of ['step', 'image']) {
      const ofType = list.filter((reference) => reference.type === type)
      Object.assign(resolutions, await resolveWithAssisted(supabase, ofType, brotherhoodId))
    }
    await refineWithinBrotherhood(supabase, resolutions, list, brotherhoodId)
  }
  return resolutions
}

// Vuelve a resolver solo las referencias de Pasos y titulares cuya Hermandad ha
// decidido el editor a mano (la primera resolución no conocía su contexto).
export async function refreshScopedReferences(supabase, records, resolutions, decisions = {}) {
  const { references } = collectReferences(records)
  const scoped = references.filter((reference) => reference.scopeKey && decisions.refs?.[reference.scopeKey])
  const byScope = new Map()
  for (const reference of scoped) {
    const list = byScope.get(reference.scopeKey) || []
    list.push(reference)
    byScope.set(reference.scopeKey, list)
  }
  const next = { ...resolutions }
  for (const [scopeKey, list] of byScope) {
    const brotherhoodId = decisions.refs[scopeKey]
    for (const type of ['step', 'image']) Object.assign(next, await resolveWithAssisted(supabase, list.filter((reference) => reference.type === type), brotherhoodId))
    await refineWithinBrotherhood(supabase, next, list, brotherhoodId)
  }
  return next
}

// ── Filas existentes ────────────────────────────────────────────────────────

function involvedIds(preview) {
  const brotherhoods = new Set()
  const bands = new Set()
  const steps = new Set()
  const images = new Set()
  const agents = new Set()
  const municipalities = new Set()
  const dates = new Set()
  for (const item of preview.items) {
    const { ids } = item
    if (ids.brotherhood) brotherhoods.add(ids.brotherhood)
    if (ids.municipality) municipalities.add(ids.municipality)
    for (const id of [...ids.bands, ids.band].filter(Boolean)) bands.add(id)
    for (const id of ids.steps) steps.add(id)
    for (const id of ids.images) images.add(id)
    for (const id of ids.foremen) agents.add(id)
    for (const date of [item.record.date, item.record.startDate, item.record.endDate, item.record.returnDate]) if (date) dates.add(date)
  }
  return {
    brotherhoods: [...brotherhoods], bands: [...bands], steps: [...steps], images: [...images],
    agents: [...agents], municipalities: [...municipalities], dates: [...dates],
  }
}

export async function loadStructuredExisting(supabase, preview) {
  const ids = involvedIds(preview)
  const empty = { data: [], error: null }
  const [crew, concerts, outings, cults, periods, brotherhoods] = await Promise.all([
    ids.brotherhoods.length && ids.dates.length
      ? selectRowsByIds(ids.brotherhoods, (batch) => supabase.from('events').select('entity_id, event_type, event_date, start_time, brotherhood_entity_id').eq('event_category', 'crew_call').in('brotherhood_entity_id', batch).in('event_date', ids.dates))
      : empty,
    ids.dates.length
      ? supabase.from('events').select('entity_id, event_type, event_date, start_time, municipality_id, brotherhood_entity_id').eq('event_category', 'concert').in('event_date', ids.dates)
      : empty,
    ids.dates.length
      ? supabase.from('outings').select('id, brotherhood_entity_id, outing_type, title, outing_date, departure_time, status, character, municipality_id').in('outing_date', ids.dates)
      : empty,
    ids.brotherhoods.length || ids.municipalities.length
      ? supabase.from('cults').select('id, brotherhood_entity_id, image_entity_id, cult_type, title, cult_date, municipality_id, status, created_at')
        .or([ids.brotherhoods.length && `brotherhood_entity_id.in.(${ids.brotherhoods.join(',')})`, ids.municipalities.length && `and(brotherhood_entity_id.is.null,municipality_id.in.(${ids.municipalities.join(',')}))`].filter(Boolean).join(','))
      : empty,
    ids.brotherhoods.length
      ? selectRowsByIds(ids.brotherhoods, (batch) => supabase.from('music_accompaniment_periods').select('id, brotherhood_entity_id, band_entity_id, step_entity_id, position, outing_type, year_from, year_to, is_current, status, public_band_name').in('brotherhood_entity_id', batch))
      : empty,
    ids.brotherhoods.length
      ? selectRowsByIds(ids.brotherhoods, (batch) => supabase.from('brotherhoods').select('entity_id, municipality_id').in('entity_id', batch))
      : empty,
  ])
  const crewRows = rowsOf(crew, 'No se pudieron comprobar las igualás existentes')
  const concertRows = rowsOf(concerts, 'No se pudieron comprobar los conciertos existentes')
  const cultRows = rowsOf(cults, 'No se pudieron comprobar los cultos existentes')
  const eventIds = [...crewRows, ...concertRows].map((row) => row.entity_id)
  const [eventEntities, crewSteps, concertBands, occurrences] = await Promise.all([
    eventIds.length ? selectRowsByIds(eventIds, (batch) => supabase.from('entities').select('id, name, slug, status').in('id', batch)) : empty,
    crewRows.length ? selectRowsByIds(crewRows.map((row) => row.entity_id), (batch) => supabase.from('crew_event_steps').select('event_entity_id, step_entity_id, status').in('event_entity_id', batch)) : empty,
    concertRows.length ? selectRowsByIds(concertRows.map((row) => row.entity_id), (batch) => supabase.from('concert_event_bands').select('event_entity_id, band_entity_id, status').in('event_entity_id', batch)) : empty,
    cultRows.length ? selectRowsByIds(cultRows.map((row) => row.id), (batch) => supabase.from('cult_occurrences').select('id, cult_id, start_date, end_date, status').in('cult_id', batch)) : empty,
  ])
  const entityById = new Map(rowsOf(eventEntities, 'No se pudieron leer las convocatorias existentes').map((row) => [row.id, row]))
  const stepsByEvent = new Map()
  for (const link of rowsOf(crewSteps, 'No se pudieron leer los Pasos de las convocatorias')) {
    if (link.status === 'archived') continue
    stepsByEvent.set(link.event_entity_id, [...(stepsByEvent.get(link.event_entity_id) || []), link.step_entity_id])
  }
  const bandsByEvent = new Map()
  for (const link of rowsOf(concertBands, 'No se pudieron leer las Bandas de los conciertos')) {
    if (link.status === 'archived') continue
    bandsByEvent.set(link.event_entity_id, [...(bandsByEvent.get(link.event_entity_id) || []), link.band_entity_id])
  }
  const withEntity = (row) => ({ ...row, name: entityById.get(row.entity_id)?.name || '', status: entityById.get(row.entity_id)?.status || '' })
  return {
    crewEvents: crewRows.map((row) => ({ ...withEntity(row), steps: stepsByEvent.get(row.entity_id) || [] })),
    concerts: concertRows.map((row) => ({ ...withEntity(row), bands: bandsByEvent.get(row.entity_id) || [] })),
    outings: rowsOf(outings, 'No se pudieron comprobar las salidas existentes'),
    cults: cultRows,
    occurrences: rowsOf(occurrences, 'No se pudieron leer las ediciones de los cultos'),
    periods: rowsOf(periods, 'No se pudieron comprobar los acompañamientos existentes'),
    brotherhoodMunicipality: Object.fromEntries(rowsOf(brotherhoods, 'No se pudo leer la localidad de las Hermandades').map((row) => [row.entity_id, row.municipality_id])),
  }
}

// ── Contexto del certificador ───────────────────────────────────────────────

export async function loadCertifierBaseSnapshot(supabase, preview) {
  return loadCertifierBaseSnapshotForIds(supabase, involvedIds(preview))
}

// HC-EDITORIAL-INBOX-01: la Bandeja editorial certifica sus propuestas con el
// mismo contexto, a partir de las Hermandades, Bandas y Pasos implicados.
export async function loadCertifierBaseSnapshotForIds(supabase, input = {}) {
  const ids = {
    brotherhoods: [...new Set(input.brotherhoods || [])],
    bands: [...new Set(input.bands || [])],
    steps: [...new Set(input.steps || [])],
    images: [...new Set(input.images || [])],
    agents: [...new Set(input.agents || [])],
  }
  const empty = { data: [], error: null }
  const byIds = (table, column, list) => (list.length
    ? selectRowsByIds(list, (batch) => supabase.from(table).select(CERTIFIER_TABLES[table]).in(column, batch))
    : Promise.resolve(empty))

  const [brotherhoodImages, brotherhoodSteps, events, outings, periods, cults, brotherhoods, bands, municipalities] = await Promise.all([
    byIds('brotherhood_images', 'brotherhood_entity_id', ids.brotherhoods),
    byIds('brotherhood_steps', 'brotherhood_entity_id', ids.brotherhoods),
    byIds('events', 'brotherhood_entity_id', ids.brotherhoods),
    byIds('outings', 'brotherhood_entity_id', ids.brotherhoods),
    byIds('music_accompaniment_periods', 'brotherhood_entity_id', ids.brotherhoods),
    byIds('cults', 'brotherhood_entity_id', ids.brotherhoods),
    byIds('brotherhoods', 'entity_id', ids.brotherhoods),
    byIds('bands', 'entity_id', ids.bands),
    selectAllRows(() => supabase.from('municipalities').select(CERTIFIER_TABLES.municipalities)),
  ])
  const stepIds = [...new Set([...ids.steps, ...rowsOf(brotherhoodSteps, 'Pasos de la Hermandad').map((row) => row.step_entity_id)])]
  const imageIds = [...new Set([...ids.images, ...rowsOf(brotherhoodImages, 'Titulares de la Hermandad').map((row) => row.image_entity_id)])]
  const eventIds = rowsOf(events, 'Actos de la Hermandad').map((row) => row.entity_id)
  const outingIds = rowsOf(outings, 'Salidas de la Hermandad').map((row) => row.id)
  const periodBandIds = rowsOf(periods, 'Acompañamientos').map((row) => row.band_entity_id)

  const [imageSteps, crewSteps, crewAgents, personnel, outingEntities, media] = await Promise.all([
    byIds('image_steps', 'step_entity_id', stepIds),
    byIds('crew_event_steps', 'event_entity_id', eventIds),
    byIds('crew_event_agents', 'event_entity_id', eventIds),
    byIds('step_personnel_periods', 'step_entity_id', stepIds),
    byIds('outing_entities', 'outing_id', outingIds),
    byIds('entity_media', 'entity_id', [...stepIds, ...imageIds, ...ids.brotherhoods, ...eventIds]),
  ])
  const agentIds = rowsOf(crewAgents, 'Capataces').map((row) => row.agent_entity_id).concat(rowsOf(personnel, 'Personal del Paso').map((row) => row.agent_entity_id))
  const entityIds = [...new Set([
    ...ids.brotherhoods, ...ids.bands, ...ids.agents, ...stepIds, ...imageIds, ...eventIds, ...agentIds, ...periodBandIds,
    ...rowsOf(outingEntities, 'Entidades de las salidas').map((row) => row.entity_id),
  ].filter(Boolean))]
  const mediaRows = rowsOf(media, 'Multimedia')
  const [entities, assets] = await Promise.all([
    byIds('entities', 'id', entityIds),
    byIds('media_assets', 'id', [...new Set(mediaRows.map((row) => row.media_asset_id))]),
  ])

  return {
    entities: rowsOf(entities, 'Entidades relacionadas'),
    brotherhood_images: rowsOf(brotherhoodImages, 'Titulares'),
    brotherhood_steps: rowsOf(brotherhoodSteps, 'Pasos'),
    image_steps: rowsOf(imageSteps, 'Imágenes y Pasos'),
    march_authors: [],
    entity_media: mediaRows,
    media_assets: rowsOf(assets, 'Archivos multimedia'),
    music_accompaniment_periods: rowsOf(periods, 'Acompañamientos'),
    outings: rowsOf(outings, 'Salidas'),
    municipalities: rowsOf(municipalities, 'Localidades'),
    brotherhoods: rowsOf(brotherhoods, 'Hermandades'),
    outing_entities: rowsOf(outingEntities, 'Entidades de las salidas'),
    outing_music_positions: [],
    outing_music_assignments: [],
    cults: rowsOf(cults, 'Cultos'),
    bands: rowsOf(bands, 'Bandas'),
    events: rowsOf(events, 'Actos'),
    crew_event_steps: rowsOf(crewSteps, 'Pasos de las convocatorias'),
    crew_event_agents: rowsOf(crewAgents, 'Capataces de las convocatorias'),
    step_personnel_periods: rowsOf(personnel, 'Personal de los Pasos'),
    source_links: [],
  }
}

async function takenSlugs(supabase, records) {
  const entitySlugs = records.filter((record) => record.table === 'entities' && record.data.slug).map((record) => record.data.slug)
  const outingSlugs = records.filter((record) => record.table === 'outings' && record.data.slug).map((record) => record.data.slug)
  const [entities, outings] = await Promise.all([
    entitySlugs.length ? selectRowsByIds(entitySlugs, (batch) => supabase.from('entities').select('slug').in('slug', batch)) : { data: [], error: null },
    outingSlugs.length ? selectRowsByIds(outingSlugs, (batch) => supabase.from('outings').select('slug').in('slug', batch)) : { data: [], error: null },
  ])
  return {
    entitySlugs: rowsOf(entities, 'No se pudieron comprobar las direcciones').map((row) => row.slug),
    outingSlugs: rowsOf(outings, 'No se pudieron comprobar las direcciones de las salidas').map((row) => row.slug),
  }
}

/**
 * Vista previa completa de una incorporación: duplicados frescos, certificación
 * y registros del lote. Se recalcula en cada visita: si alguien carga a mano el
 * mismo acto mientras tanto, aparece como duplicado.
 */
export async function computeStructuredReview(supabase, analysis, decisions = {}, { now = new Date(), certify = true, pending = null, exclude = {} } = {}) {
  const today = madridToday(now)
  const seasonYear = musicSeasonYear(today)
  const parsed = { document: analysis.document, records: analysis.records }
  const resolutions = analysis.resolutions || {}
  const draft = buildStructuredPreview({ parsed, resolutions, decisions, today })
  const [found, waiting] = await Promise.all([
    loadStructuredExisting(supabase, draft),
    pending || loadPendingActs(supabase, { today }),
  ])
  const existing = { ...found, pending: waiting.filter((act) => !(act.importId && act.importId === exclude.importId) && !(act.batchId && act.batchId === exclude.batchId)) }
  const preview = buildStructuredPreview({ parsed, resolutions, existing, decisions, today })

  const options = { document: analysis.document, existing, newId: randomUUID, today, seasonYear, accessedAt: today }
  let built = buildStructuredBulkRecords(preview, options)
  const taken = await takenSlugs(supabase, built.records)
  if (taken.entitySlugs.length || taken.outingSlugs.length) {
    built = buildStructuredBulkRecords(preview, { ...options, existing: { ...existing, entitySlugs: taken.entitySlugs, outingSlugs: taken.outingSlugs } })
  }

  let certification = { byIndex: {}, summary: { P0: 0, P1: 0, P2: 0 }, coverage: [], skipped: !certify }
  if (certify && built.planned.length) {
    try {
      const baseSnapshot = await loadCertifierBaseSnapshot(supabase, preview)
      certification = certifyStructuredPlan({ baseSnapshot, records: built.records, planned: built.planned, today, now })
    } catch (error) {
      certification = { ...certification, error: error instanceof Error ? error.message : 'El certificador no pudo ejecutarse.' }
    }
  }
  return { today, seasonYear, preview, existing, built, certification }
}
