// HC-MEDIA-AUTO-01 · Automatización visual y relaciones de cuadrillas.
//
// Módulo puro (node --test), sin Supabase ni Next.js. Recibe las filas ya leídas
// (las mismas tablas del certificador editorial, lib/integrity/certifier/tables.js)
// y devuelve un plan operativo:
//
//   - qué foto ve la web en cada Paso y en cada igualá o ensayo (misma cadena que
//     lib/crew-event-photo.js y lib/supabase/entity-media.js, sin inventar nada);
//   - qué fotografías ya subidas pueden reutilizarse sin volver a subirlas;
//   - Pasos pendientes de foto, priorizados por su igualá más próxima;
//   - Hermandades sin escudo, escudos repetidos y archivos subidos dos veces;
//   - problemas de resolución, encuadre, fondo y crédito;
//   - capataces propuestos para cada convocatoria a partir de los periodos
//     vigentes del Paso (step_personnel_periods), solo cuando no hay ambigüedad;
//   - convocatorias sin Paso o con un Paso que no es de su Hermandad.
//
// Lo usan el certificador editorial (comprobaciones e informe diario) y la
// página del Panel «Datos → Fotos y cuadrillas», que aplica las propuestas a un
// toque. Este módulo nunca escribe datos.

import { blank, groupBy, isCurrentRelation, normalizeName } from '../model.js'
import { titularCandidatesByStep } from '../../crew-event-photo.js'
import { crewEventTypeLabel } from '../../crew-events.js'

// ---------------------------------------------------------------------------
// Autorización de las fotografías
// ---------------------------------------------------------------------------

// Mismos derechos que la web acepta para publicar una fotografía.
export const REUSABLE_RIGHTS = new Set(['owned', 'authorized', 'licensed', 'public_domain'])

const OPEN_LICENSES = new Set(['CC BY 1.0', 'CC BY 2.0', 'CC BY 2.5', 'CC BY 3.0', 'CC BY 4.0', 'CC BY-SA 1.0', 'CC BY-SA 2.0', 'CC BY-SA 2.5', 'CC BY-SA 3.0', 'CC BY-SA 4.0'])
const PUBLIC_DOMAIN_LICENSES = new Set(['cc0 1.0', 'public domain mark 1.0', 'pdm 1.0', 'public domain', 'dominio público'])

const filled = (value) => !blank(String(value ?? '').trim())

// Réplica de open_media_provenance_is_valid (Supabase): una foto con licencia
// abierta o de dominio público solo cuenta si su procedencia está completa.
// Propias y autorizadas no necesitan más (la autorización consta en el Panel).
export function hasSufficientAuthorization(asset) {
  if (!asset || !REUSABLE_RIGHTS.has(asset.rights_status)) return false
  if (asset.rights_status === 'owned' || asset.rights_status === 'authorized') return true
  // En la lectura pública estas columnas pueden no llegar: si la fila se ve, la
  // política de Supabase ya ha validado la procedencia.
  if (!('permission_notes' in asset) && !('rights_holder' in asset)) return true
  const required = ['license', 'author_name', 'rights_holder', 'source_name', 'source_url', 'alt_text', 'permission_notes']
  if (!required.every((key) => filled(asset[key]))) return false
  const url = String(asset.source_url).trim()
  if (!/^https:\/\/\S+$/i.test(url)) return false
  if (/^https:\/\/(www\.)?(google\.[^/]+\/search|bing\.com\/search|search\.yahoo\.com\/)/i.test(url)) return false
  const license = String(asset.license).trim()
  if (asset.rights_status === 'licensed' && !OPEN_LICENSES.has(license.toUpperCase())) return false
  if (asset.rights_status === 'public_domain' && !PUBLIC_DOMAIN_LICENSES.has(license.toLowerCase())) return false
  return true
}

export function isUsablePhoto(asset) {
  return Boolean(asset && asset.media_type === 'image' && filled(asset.storage_path) && hasSufficientAuthorization(asset))
}

// Relaciones que no se reconvierten en portada (mismo criterio que lib/crew-photo-edit.js).
const RESERVED_RELATIONS = new Set(['hero', 'logo'])

// ---------------------------------------------------------------------------
// Índice multimedia: qué portada ve la web en cada ficha
// ---------------------------------------------------------------------------

function rowsOf(snapshot, table) {
  return Array.isArray(snapshot?.[table]) ? snapshot[table] : []
}

// Misma elección que getPublishedEntityCoverMediaMap: por sort_order, la primera
// relación de portada; en una Hermandad, primero la «hero». Si esa portada no
// tiene derechos, la web no busca otra: la ficha se queda sin foto.
export function buildMediaIndex(snapshot) {
  const assets = new Map(rowsOf(snapshot, 'media_assets').map((asset) => [asset.id, asset]))
  const types = new Map(rowsOf(snapshot, 'entities').map((entity) => [entity.id, entity.entity_type]))
  const links = rowsOf(snapshot, 'entity_media')
  const byEntity = groupBy(links, (link) => link.entity_id)
  for (const list of byEntity.values()) list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const byAsset = groupBy(links, (link) => link.media_asset_id)

  const coverLink = (entityId) => {
    const list = byEntity.get(entityId) || []
    if (types.get(entityId) === 'brotherhood') return list.find((link) => link.relation_type === 'hero') || list.find((link) => link.is_cover) || null
    return list.find((link) => link.is_cover) || null
  }
  const coverPhoto = (entityId) => {
    const link = coverLink(entityId)
    const asset = link ? assets.get(link.media_asset_id) : null
    return link && isUsablePhoto(asset) ? { link, asset } : null
  }
  // Fotos con derechos ya vinculadas a la ficha que no son su portada.
  const gallery = (entityId) => (byEntity.get(entityId) || [])
    .filter((link) => !link.is_cover && !RESERVED_RELATIONS.has(link.relation_type) && isUsablePhoto(assets.get(link.media_asset_id)))
    .map((link) => ({ link, asset: assets.get(link.media_asset_id) }))

  return { assets, byEntity, byAsset, coverLink, coverPhoto, gallery }
}

// ---------------------------------------------------------------------------
// Capataces
// ---------------------------------------------------------------------------

// Roles que designan al capataz del Paso. «Auxiliar» y «Equipo de capataces y
// auxiliares» no identifican a una persona responsable: nunca se proponen.
const FOREMAN_ROLES = new Set(['capataz', 'capataz general', 'capataz de paso', 'capataces'])

export function isForemanRole(role) {
  return FOREMAN_ROLES.has(normalizeName(role))
}

function roleForCall(role) {
  return normalizeName(role) === 'capataz general' ? 'Capataz general' : 'Capataz'
}

// ¿El periodo cubre la fecha de la convocatoria? Las fechas exactas mandan; un
// año de fin anterior al de la cita no descarta el periodo (en estas fichas
// «hasta 2026» suele significar «documentado en 2026»), pero lo marca como dudoso.
export function periodCoverage(period, date) {
  if (!date) return 'unknown'
  if (period.date_from && period.date_from > date) return 'outside'
  if (period.date_to && period.date_to < date) return 'outside'
  const year = Number(String(date).slice(0, 4))
  if (!period.date_from && period.year_from && Number(period.year_from) > year) return 'outside'
  if (!period.date_to && period.year_to && Number(period.year_to) < year) return 'doubtful'
  return 'covered'
}

// ---------------------------------------------------------------------------
// Plan completo
// ---------------------------------------------------------------------------

const INACTIVE_CALL_STATUS = new Set(['cancelled', 'suspended'])
const STEP_KEYWORDS = ['palio', 'misterio', 'cristo', 'virgen', 'cruz', 'nino', 'gloria', 'simpecado']

const DAY_MS = 86_400_000
function daysFrom(today, date) {
  const a = Date.parse(`${today}T00:00:00Z`)
  const b = Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / DAY_MS)
}

function extensionOf(path) {
  const match = String(path || '').split('?')[0].match(/\.([a-z0-9]+)$/i)
  return match ? match[1].toLowerCase() : ''
}

function baseNameOf(path) {
  return String(path || '').split('?')[0].split('/').pop().toLowerCase()
}

const UUID_FOLDER = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\//i

// Medidas mínimas para que una foto se vea nítida en las tarjetas (3:2 en
// móvil, a doble densidad) y en las fichas. Un cartel se ve entero y pequeño.
export const MIN_PHOTO_LONG_SIDE = 1200
export const MIN_POSTER_LONG_SIDE = 900
// Por debajo, la foto se ve borrosa ya en la tarjeta del móvil.
export const MIN_ACCEPTABLE_LONG_SIDE = 800

// Problemas de una portada en uso: resolución, encuadre, fondo y crédito.
export function photoQualityProblems(link, asset, { role = 'photo' } = {}) {
  const problems = []
  if (!asset) return problems
  const poster = link?.fit_mode === 'contain' && role === 'event'
  const width = Number(asset.width_px) || 0
  const height = Number(asset.height_px) || 0
  const longSide = Math.max(width, height)
  const minimum = poster ? MIN_POSTER_LONG_SIDE : MIN_PHOTO_LONG_SIDE
  if (longSide && longSide < minimum) problems.push({ key: 'resolution', severe: longSide < MIN_ACCEPTABLE_LONG_SIDE, text: `resolución baja (${width}×${height} px; mínimo recomendado ${minimum} px en el lado mayor)` })
  if (!poster && link?.fit_mode !== 'contain' && link?.focus_x == null) problems.push({ key: 'framing', text: 'sin punto de encuadre: en móvil se recorta por el centro' })
  if (!poster && width && height && height > width * 1.15 && link?.fit_mode !== 'contain' && link?.mobile_focus_y == null && Number(link?.focus_y ?? 50) === 50) {
    problems.push({ key: 'framing', text: 'foto vertical recortada en horizontal sin encuadre vertical: puede cortar la cabeza o el paso' })
  }
  if (role !== 'event' && link?.fit_mode === 'contain') problems.push({ key: 'background', text: 'se muestra entera con bandas de fondo; como foto de ficha conviene encuadrarla' })
  const credit = String(asset.author_name || '').trim() || (/^hermandad\b/i.test(String(asset.source_name || '')) ? asset.source_name : '')
  if (!credit) problems.push({ key: 'credit', text: 'sin crédito visible (autor o Hermandad)' })
  return problems
}

// snapshot: filas de las tablas del certificador. today: AAAA-MM-DD (Madrid).
export function buildMediaCrewPlan(snapshot, { today } = {}) {
  if (!today) throw new Error('buildMediaCrewPlan necesita la fecha de referencia (today).')
  const entities = new Map(rowsOf(snapshot, 'entities').map((entity) => [entity.id, entity]))
  const name = (id, fallback = '') => entities.get(id)?.name || fallback
  const isPublished = (id) => entities.get(id)?.status === 'published'
  const index = buildMediaIndex(snapshot)

  // Imágenes candidatas de cada Paso (titular o procesional, vigentes y publicadas).
  const imageLinks = rowsOf(snapshot, 'image_steps').filter(isCurrentRelation)
  const titularsByStep = new Map([...titularCandidatesByStep(imageLinks)].map(([stepId, list]) => [stepId, list.filter((item) => isPublished(item.id))]))
  const imagesOfStep = groupBy(imageLinks, (row) => row.step_entity_id)

  // Pasos vigentes de cada Hermandad y Hermandades de cada Paso.
  const brotherhoodSteps = rowsOf(snapshot, 'brotherhood_steps').filter(isCurrentRelation)
  const stepsOfBrotherhood = groupBy(brotherhoodSteps, (row) => row.brotherhood_entity_id)
  const brotherhoodsOfStep = groupBy(brotherhoodSteps, (row) => row.step_entity_id)
  const imagesOfBrotherhood = groupBy(rowsOf(snapshot, 'brotherhood_images').filter(isCurrentRelation), (row) => row.brotherhood_entity_id)

  // -------------------------------------------------------------------------
  // Foto de cada Paso
  // -------------------------------------------------------------------------
  const stepPhotoCache = new Map()
  const stepPhoto = (stepId) => {
    if (stepPhotoCache.has(stepId)) return stepPhotoCache.get(stepId)
    let status
    const own = index.coverPhoto(stepId)
    if (own) status = { kind: 'own', assetId: own.asset.id, link: own.link, asset: own.asset }
    if (!status) {
      for (const candidate of titularsByStep.get(stepId) || []) {
        const photo = index.coverPhoto(candidate.id)
        if (photo) { status = { kind: 'titular', imageId: candidate.id, imageName: name(candidate.id), assetId: photo.asset.id, link: photo.link, asset: photo.asset }; break }
      }
    }
    if (!status) {
      const gallery = index.gallery(stepId)
      if (gallery.length) status = { kind: 'gallery', assetId: gallery[0].asset.id, link: gallery[0].link, asset: gallery[0].asset }
    }
    if (!status) {
      const cover = index.coverLink(stepId)
      const asset = cover ? index.assets.get(cover.media_asset_id) : null
      status = cover
        ? { kind: 'blocked', assetId: cover.media_asset_id, rights: asset?.rights_status || 'desconocidos' }
        : { kind: 'none' }
    }
    stepPhotoCache.set(stepId, status)
    return status
  }

  // -------------------------------------------------------------------------
  // Convocatorias próximas (igualás, ensayos…)
  // -------------------------------------------------------------------------
  const callSteps = groupBy(rowsOf(snapshot, 'crew_event_steps').filter((row) => row.status === 'published'), (row) => row.event_entity_id)
  const callAgents = groupBy(rowsOf(snapshot, 'crew_event_agents').filter((row) => row.status !== 'archived'), (row) => row.event_entity_id)
  const periodsOfStep = groupBy(rowsOf(snapshot, 'step_personnel_periods').filter((row) => row.status === 'published' && row.is_current && isForemanRole(row.role_name)), (row) => row.step_entity_id)
  const brotherhoodRecords = new Map(rowsOf(snapshot, 'brotherhoods').map((row) => [row.entity_id, row]))

  const upcoming = rowsOf(snapshot, 'events')
    .filter((event) => event.event_category === 'crew_call' && event.event_date && event.event_date >= today && !INACTIVE_CALL_STATUS.has(event.event_status) && isPublished(event.entity_id))
    .sort((a, b) => a.event_date.localeCompare(b.event_date) || String(a.start_time || '99').localeCompare(String(b.start_time || '99')) || name(a.entity_id).localeCompare(name(b.entity_id), 'es'))

  const isStepOfBrotherhood = (stepId, brotherhoodId) => !brotherhoodId
    || (brotherhoodsOfStep.get(stepId) || []).some((row) => row.brotherhood_entity_id === brotherhoodId)

  function stepSuggestion(event) {
    const steps = (stepsOfBrotherhood.get(event.brotherhood_entity_id) || []).map((row) => row.step_entity_id).filter(isPublished)
    const unique = [...new Set(steps)]
    if (unique.length === 1) return { stepId: unique[0], stepName: name(unique[0]), reason: 'único Paso vigente de la Hermandad' }
    const title = normalizeName(name(event.entity_id))
    for (const keyword of STEP_KEYWORDS) {
      if (!new RegExp(`\\b${keyword}\\b`).test(title)) continue
      const matches = unique.filter((id) => new RegExp(`\\b${keyword}\\b`).test(normalizeName(name(id))))
      if (matches.length === 1) return { stepId: matches[0], stepName: name(matches[0]), reason: `el título de la convocatoria nombra «${keyword}»` }
    }
    return null
  }

  function staffFor(event, steps) {
    const linked = callAgents.get(event.entity_id) || []
    if (linked.some((row) => row.status === 'published')) return { status: 'assigned', proposals: [], notes: [] }
    if (!steps.length) return { status: 'no-step', proposals: [], notes: ['La convocatoria no tiene Paso vinculado: sin Paso no se puede proponer capataz.'] }
    const notes = []
    const proposals = []
    const seen = new Set()
    let ambiguous = false
    let blocked = false
    let doubtful = false
    let mismatch = false
    for (const step of steps) {
      if (!isStepOfBrotherhood(step.step_entity_id, event.brotherhood_entity_id)) {
        mismatch = true
        notes.push(`«${name(step.step_entity_id, 'Paso')}» no figura como Paso vigente de ${name(event.brotherhood_entity_id, 'la Hermandad')}.`)
        continue
      }
      const candidates = (periodsOfStep.get(step.step_entity_id) || [])
        .map((period) => ({ period, coverage: periodCoverage(period, event.event_date) }))
        .filter(({ period, coverage }) => coverage !== 'outside' && entities.get(period.agent_entity_id) && entities.get(period.agent_entity_id).status !== 'archived')
      const agents = [...new Set(candidates.map(({ period }) => period.agent_entity_id))]
      if (!agents.length) { notes.push(`«${name(step.step_entity_id, 'Paso')}» no tiene capataz vigente registrado.`); continue }
      if (agents.length > 1) {
        ambiguous = true
        notes.push(`«${name(step.step_entity_id, 'Paso')}» tiene varios capataces vigentes (${agents.map((id) => name(id, 'sin nombre')).join(', ')}): elegir a mano.`)
        continue
      }
      const [{ period, coverage }] = candidates
      if (coverage === 'doubtful') {
        doubtful = true
        notes.push(`El periodo de ${name(period.agent_entity_id)} en «${name(step.step_entity_id)}» figura hasta ${period.year_to}: confirmar antes de asignarlo.`)
        continue
      }
      if (!isPublished(period.agent_entity_id)) {
        blocked = true
        notes.push(`${name(period.agent_entity_id, 'La persona')} es el capataz vigente de «${name(step.step_entity_id)}», pero su ficha no está publicada: publicarla antes de vincularla.`)
        continue
      }
      // Ya vinculado en borrador o revisión: no se propone de nuevo.
      if (linked.some((row) => row.agent_entity_id === period.agent_entity_id)) {
        notes.push(`${name(period.agent_entity_id)} ya está vinculado sin publicar.`)
        continue
      }
      if (seen.has(period.agent_entity_id)) continue
      seen.add(period.agent_entity_id)
      const since = period.date_from ? String(period.date_from).slice(0, 4) : (period.year_from ? String(period.year_from) : '')
      const periodNote = String(period.date_from_text || '').trim().replace(/\.$/, '')
      proposals.push({
        eventId: event.entity_id,
        stepId: step.step_entity_id,
        stepName: name(step.step_entity_id),
        agentId: period.agent_entity_id,
        agentName: name(period.agent_entity_id),
        role: roleForCall(period.role_name),
        periodId: period.id,
        since,
        evidence: `Capataz vigente de «${name(step.step_entity_id)}»${since ? ` desde ${since}` : ''} según su periodo publicado${periodNote && periodNote !== since ? ` («${periodNote}»)` : ''}.`,
      })
    }
    const status = mismatch && !proposals.length ? 'step-mismatch'
      : proposals.length ? 'proposed'
        : ambiguous ? 'ambiguous'
          : blocked ? 'agent-not-public'
            : doubtful ? 'doubtful'
              : 'none'
    return { status, proposals, notes }
  }

  function callPhoto(event, steps) {
    const own = index.coverPhoto(event.entity_id)
    if (own) return { source: own.link.fit_mode === 'contain' ? 'poster' : 'event', assetId: own.asset.id }
    for (const step of steps) {
      const photo = stepPhoto(step.step_entity_id)
      if (photo.kind === 'own' || photo.kind === 'titular') return { source: photo.kind === 'own' ? 'step' : 'titular', assetId: photo.assetId }
    }
    if (filled(brotherhoodRecords.get(event.brotherhood_entity_id)?.crest_path)) return { source: 'crest' }
    return { source: 'nothing' }
  }

  const calls = upcoming.map((event) => {
    const steps = (callSteps.get(event.entity_id) || []).sort((a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) || (a.sort_order ?? 0) - (b.sort_order ?? 0))
    const entity = entities.get(event.entity_id)
    return {
      id: event.entity_id,
      name: entity?.name || 'Convocatoria',
      slug: entity?.slug || '',
      date: event.event_date,
      startTime: String(event.start_time || '').slice(0, 5),
      daysToCall: daysFrom(today, event.event_date),
      type: event.event_type || '',
      typeLabel: crewEventTypeLabel(event.event_type),
      brotherhoodId: event.brotherhood_entity_id || '',
      brotherhoodName: name(event.brotherhood_entity_id, 'Hermandad por confirmar'),
      steps: steps.map((step) => ({ id: step.step_entity_id, name: name(step.step_entity_id, 'Paso'), photo: stepPhoto(step.step_entity_id).kind })),
      mismatchedSteps: steps.filter((step) => !isStepOfBrotherhood(step.step_entity_id, event.brotherhood_entity_id)).map((step) => ({ id: step.step_entity_id, name: name(step.step_entity_id, 'Paso') })),
      photo: callPhoto(event, steps),
      staff: staffFor(event, steps),
      stepSuggestion: steps.length ? null : stepSuggestion(event),
    }
  })
  const callById = new Map(calls.map((call) => [call.id, call]))
  const nextCallOfStep = new Map()
  for (const call of calls) for (const step of call.steps) if (!nextCallOfStep.has(step.id)) nextCallOfStep.set(step.id, call)

  // -------------------------------------------------------------------------
  // Pasos pendientes de foto (los de igualá próxima primero)
  // -------------------------------------------------------------------------
  const stepsPending = rowsOf(snapshot, 'entities')
    .filter((entity) => entity.entity_type === 'step' && entity.status === 'published')
    .map((entity) => ({ entity, photo: stepPhoto(entity.id) }))
    .filter(({ photo }) => photo.kind !== 'own' && photo.kind !== 'titular')
    .map(({ entity, photo }) => {
      const next = nextCallOfStep.get(entity.id)
      const brotherhoodId = (brotherhoodsOfStep.get(entity.id) || [])[0]?.brotherhood_entity_id || ''
      return {
        stepId: entity.id,
        stepName: entity.name,
        slug: entity.slug || '',
        brotherhoodId,
        brotherhoodName: name(brotherhoodId),
        kind: photo.kind,
        rights: photo.rights || '',
        nextCallId: next?.id || '',
        nextCallDate: next?.date || '',
        nextCallName: next?.name || '',
      }
    })
    .sort((a, b) => (a.nextCallDate || '9999').localeCompare(b.nextCallDate || '9999') || a.stepName.localeCompare(b.stepName, 'es'))

  // -------------------------------------------------------------------------
  // Fotografías reutilizables (una sola subida)
  // -------------------------------------------------------------------------
  const photoReuse = []
  const reuseSeen = new Set()
  for (const call of calls) {
    const own = index.coverPhoto(call.id)
    if (!own || own.link.fit_mode === 'contain' || call.steps.length !== 1) continue
    const step = call.steps[0]
    const status = stepPhoto(step.id)
    if (status.kind === 'own' || status.kind === 'blocked' || reuseSeen.has(step.id)) continue
    reuseSeen.add(step.id)
    photoReuse.push({
      kind: 'event-photo-to-step',
      stepId: step.id,
      stepName: step.name,
      assetId: own.asset.id,
      sourceLinkId: own.link.id,
      sourceEntityId: call.id,
      sourceName: call.name,
      nextCallId: call.id,
      nextCallDate: call.date,
      text: `La foto subida para «${call.name}» es del Paso «${step.name}», que no tiene portada propia: vincularla al Paso la reutiliza en todas sus igualás, su ficha y el programa de mano sin volver a subirla.`,
    })
  }
  for (const pending of stepsPending) {
    if (pending.kind !== 'gallery' || reuseSeen.has(pending.stepId)) continue
    const status = stepPhoto(pending.stepId)
    reuseSeen.add(pending.stepId)
    photoReuse.push({
      kind: 'gallery-to-cover',
      stepId: pending.stepId,
      stepName: pending.stepName,
      assetId: status.assetId,
      sourceLinkId: status.link.id,
      sourceEntityId: pending.stepId,
      sourceName: pending.stepName,
      nextCallId: pending.nextCallId,
      nextCallDate: pending.nextCallDate,
      text: `«${pending.stepName}» ya tiene una foto con derechos en su galería, pero ninguna marcada como portada: la web no la muestra.`,
    })
  }
  // Paso sin foto ni imágenes vinculadas cuya Hermandad tiene una imagen con
  // foto que el propio nombre del Paso identifica sin dudas: falta la relación.
  const relationHints = []
  for (const pending of stepsPending) {
    if (pending.kind !== 'none' || (imagesOfStep.get(pending.stepId) || []).length) continue
    const stepName = ` ${normalizeName(pending.stepName)} `
    const matches = (imagesOfBrotherhood.get(pending.brotherhoodId) || [])
      .map((row) => row.image_entity_id)
      .filter((id) => isPublished(id) && index.coverPhoto(id) && normalizeName(name(id)).length >= 8 && stepName.includes(` ${normalizeName(name(id))} `))
    if (matches.length !== 1) continue
    relationHints.push({
      kind: 'link-titular',
      stepId: pending.stepId,
      stepName: pending.stepName,
      imageId: matches[0],
      imageName: name(matches[0]),
      nextCallId: pending.nextCallId,
      nextCallDate: pending.nextCallDate,
      text: `«${pending.stepName}» no tiene imágenes vinculadas; «${name(matches[0])}», titular de ${pending.brotherhoodName || 'su Hermandad'}, tiene foto. Vincularla al Paso («Procesiona en») le daría foto heredada.`,
    })
  }

  // -------------------------------------------------------------------------
  // Escudos
  // -------------------------------------------------------------------------
  const nextActOf = new Map()
  const considerAct = (brotherhoodId, date) => {
    if (!brotherhoodId || !date || date < today) return
    const current = nextActOf.get(brotherhoodId)
    if (!current || date < current) nextActOf.set(brotherhoodId, date)
  }
  for (const outing of rowsOf(snapshot, 'outings')) if (outing.status === 'published') considerAct(outing.brotherhood_entity_id, outing.outing_date)
  for (const event of rowsOf(snapshot, 'events')) if (isPublished(event.entity_id)) considerAct(event.brotherhood_entity_id, event.event_date)

  const publishedBrotherhoods = rowsOf(snapshot, 'brotherhoods').filter((row) => isPublished(row.entity_id))
  const crestsMissing = publishedBrotherhoods
    .filter((row) => !filled(row.crest_path))
    .map((row) => ({ brotherhoodId: row.entity_id, name: name(row.entity_id), slug: entities.get(row.entity_id)?.slug || '', nextActDate: nextActOf.get(row.entity_id) || '' }))
    .sort((a, b) => (a.nextActDate || '9999').localeCompare(b.nextActDate || '9999') || a.name.localeCompare(b.name, 'es'))

  const crestIssues = []
  const byCrest = groupBy(publishedBrotherhoods.filter((row) => filled(row.crest_path)), (row) => baseNameOf(row.crest_path))
  for (const [baseName, group] of byCrest) {
    // Un nombre genérico («escudo.png») en carpetas distintas no es el mismo archivo.
    const samePath = groupBy(group, (row) => String(row.crest_path).split('?')[0])
    const duplicated = [...samePath.values()].filter((list) => list.length > 1)
    const generic = /^(escudo|crest|logo)\.[a-z]+$/.test(baseName)
    const sets = duplicated.length ? duplicated : (!generic && group.length > 1 ? [group] : [])
    for (const list of sets) {
      for (const row of list) {
        crestIssues.push({
          kind: 'duplicate', brotherhoodId: row.entity_id, name: name(row.entity_id), nextActDate: nextActOf.get(row.entity_id) || '',
          others: list.filter((other) => other !== row).map((other) => other.entity_id),
          text: `Mismo archivo de escudo que ${list.filter((other) => other !== row).map((other) => `«${name(other.entity_id)}»`).join(', ')} (${baseName}).`,
        })
      }
    }
  }
  for (const row of publishedBrotherhoods) {
    const extension = extensionOf(row.crest_path)
    if (!['jpg', 'jpeg'].includes(extension)) continue
    crestIssues.push({ kind: 'background', brotherhoodId: row.entity_id, name: name(row.entity_id), nextActDate: nextActOf.get(row.entity_id) || '', others: [], text: `Escudo en ${extension.toUpperCase()}: lleva fondo opaco y se ve como un recuadro sobre los colores de la ficha. Conviene PNG, WebP o SVG sin fondo.` })
  }

  // -------------------------------------------------------------------------
  // Archivos subidos dos veces
  // -------------------------------------------------------------------------
  // Sin huella del archivo en la base, se agrupan por carpeta (la ficha para la
  // que se subió) y título: es el rastro de una subida repetida.
  const duplicateUploads = []
  const images = rowsOf(snapshot, 'media_assets').filter((asset) => asset.media_type === 'image' && filled(asset.title))
  const groups = groupBy(images, (asset) => {
    const folder = String(asset.storage_path || '').match(UUID_FOLDER)?.[1]
    return folder ? `${folder}|${normalizeName(asset.title)}` : null
  })
  for (const [key, group] of groups) {
    if (group.length < 2) continue
    const [folder] = key.split('|')
    const used = group.filter((asset) => (index.byAsset.get(asset.id) || []).length)
    const covers = group.filter((asset) => (index.byAsset.get(asset.id) || []).some((link) => link.is_cover || link.relation_type === 'hero'))
    const unused = group.length - used.length
    duplicateUploads.push({
      entityId: entities.has(folder) ? folder : '',
      entityName: name(folder, group[0].title),
      entityType: entities.get(folder)?.entity_type || 'media',
      title: group[0].title,
      assetIds: group.map((asset) => asset.id),
      count: group.length,
      inUse: used.length,
      covers: covers.length,
      unused,
      latest: group.map((asset) => String(asset.updated_at || asset.created_at || '')).sort().pop() || '',
      text: `${group.length} archivos con el mismo título («${group[0].title}») subidos para la misma ficha; ${covers.length} de portada, ${used.length - covers.length} en galería y ${unused} sin uso.`,
    })
  }
  duplicateUploads.sort((a, b) => b.count - a.count || a.entityName.localeCompare(b.entityName, 'es'))
  const unusedUploads = rowsOf(snapshot, 'media_assets').filter((asset) => !(index.byAsset.get(asset.id) || []).length).length

  // -------------------------------------------------------------------------
  // Calidad de las portadas en uso
  // -------------------------------------------------------------------------
  const quality = []
  const qualitySeen = new Set()
  const inspectCover = (entityId, role, context = {}) => {
    const photo = index.coverPhoto(entityId)
    if (!photo) return
    const key = `${photo.link.id}`
    if (qualitySeen.has(key)) return
    qualitySeen.add(key)
    const problems = photoQualityProblems(photo.link, photo.asset, { role })
    if (!problems.length) return
    quality.push({
      entityId,
      entityName: name(entityId),
      entityType: entities.get(entityId)?.entity_type || role,
      assetId: photo.asset.id,
      linkId: photo.link.id,
      problems,
      nextCallDate: context.nextCallDate || '',
      nextCallId: context.nextCallId || '',
    })
  }
  for (const call of calls) {
    inspectCover(call.id, 'event', { nextCallDate: call.date, nextCallId: call.id })
    for (const step of call.steps) {
      const photo = stepPhoto(step.id)
      if (photo.kind === 'own') inspectCover(step.id, 'step', { nextCallDate: call.date, nextCallId: call.id })
      if (photo.kind === 'titular') inspectCover(photo.imageId, 'image', { nextCallDate: call.date, nextCallId: call.id })
    }
  }
  for (const entity of rowsOf(snapshot, 'entities')) {
    if (entity.status !== 'published' || !['step', 'image', 'brotherhood'].includes(entity.entity_type)) continue
    inspectCover(entity.id, entity.entity_type)
  }
  quality.sort((a, b) => (a.nextCallDate || '9999').localeCompare(b.nextCallDate || '9999') || a.entityName.localeCompare(b.entityName, 'es'))

  const staffProposals = calls.flatMap((call) => call.staff.proposals.map((proposal) => ({ ...proposal, eventName: call.name, eventSlug: call.slug, date: call.date, startTime: call.startTime, daysToCall: call.daysToCall, typeLabel: call.typeLabel, brotherhoodName: call.brotherhoodName })))
  const staffPending = calls.filter((call) => ['no-step', 'ambiguous', 'agent-not-public', 'doubtful', 'step-mismatch'].includes(call.staff.status))

  const count = (list, predicate) => list.filter(predicate).length
  return {
    today,
    calls,
    staffProposals,
    staffPending,
    stepsPending,
    photoReuse,
    relationHints,
    crestsMissing,
    crestIssues,
    duplicateUploads,
    quality,
    summary: {
      upcomingCalls: calls.length,
      callsWithoutForeman: count(calls, (call) => call.staff.status !== 'assigned'),
      foremanProposals: staffProposals.length,
      callsWithProposal: count(calls, (call) => call.staff.status === 'proposed'),
      callsAmbiguous: count(calls, (call) => call.staff.status === 'ambiguous'),
      callsAgentNotPublic: count(calls, (call) => call.staff.status === 'agent-not-public'),
      callsDoubtful: count(calls, (call) => call.staff.status === 'doubtful'),
      callsWithoutStep: count(calls, (call) => call.staff.status === 'no-step' || (!call.steps.length)),
      callsStepMismatch: count(calls, (call) => call.mismatchedSteps.length),
      callsWithoutPhoto: count(calls, (call) => call.photo.source === 'crest' || call.photo.source === 'nothing'),
      callsShowingNothing: count(calls, (call) => call.photo.source === 'nothing'),
      stepsPending: stepsPending.length,
      stepsPendingWithCall: count(stepsPending, (step) => step.nextCallId),
      stepsInherited: count(rowsOf(snapshot, 'entities'), (entity) => entity.entity_type === 'step' && entity.status === 'published' && stepPhoto(entity.id).kind === 'titular'),
      photoReuse: photoReuse.length,
      relationHints: relationHints.length,
      crestsMissing: crestsMissing.length,
      crestsMissingWithAct: count(crestsMissing, (row) => row.nextActDate),
      crestIssues: crestIssues.length,
      duplicateUploads: duplicateUploads.length,
      unusedUploads,
      qualityIssues: quality.length,
      unknownDimensions: count(rowsOf(snapshot, 'media_assets'), (asset) => asset.media_type === 'image' && !(asset.width_px && asset.height_px)),
    },
    // Accesos para el certificador.
    stepPhoto,
    callById,
    nextCallOfStep,
  }
}

// Forma serializable del plan (informe JSON y Panel): sin funciones ni mapas.
export function serializeMediaCrewPlan(plan) {
  const { stepPhoto, callById, nextCallOfStep, ...rest } = plan
  return rest
}
