import { isMusicalHeritageType } from '@/lib/brotherhood-heritage-types'
import { isSecondaryFigure } from '@/lib/brotherhood-image-relations'
import { getHermandadPageBySlug as getBaseHermandadPageBySlug } from '@/lib/supabase/brotherhoods'
import { classifyBrotherhoodSourceLinks } from '@/lib/brotherhood-source-scope'
import { resolveHiloMediaReference } from '@/lib/supabase/hilo-media-paths'
import { createPublicClient as createClient } from '@/lib/supabase/public'
import { buildHolidayPayload, madridParts, readOpeningHours } from '@/lib/temple-hours'

const PUBLISHED_STATUS = 'published'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function unique(values = []) {
  return [...new Set(values.filter(Boolean))]
}

function uuidIds(values = []) {
  return unique(values.filter((value) => UUID_PATTERN.test(String(value || ''))))
}

function normalized(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function withoutMusicalHeritage(items = []) {
  return items.filter((item) => !isMusicalHeritageType(item?.tipo))
}

function withoutDuplicateRecurringOutings(items = []) {
  const currentYear = String(new Date().getFullYear())
  const currentEditionKeys = new Set(
    items
      .filter((item) => item?.estado !== 'recurring')
      .filter((item) => `${item?.nombre || ''} ${item?.momento || ''}`.includes(currentYear))
      .map((item) => {
        const baseName = normalized(item?.nombre).replace(new RegExp(`\\b${currentYear}\\b`, 'g'), '').trim()
        return `${normalized(item?.tipo)}|${baseName}`
      })
      .filter((key) => key !== '|')
  )

  return items.filter((item) => {
    if (item?.estado !== 'recurring') return true
    const key = `${normalized(item?.tipo)}|${normalized(item?.nombre)}`
    return !currentEditionKeys.has(key)
  })
}

function formatAuthorship(authorship, agentName) {
  if (authorship.authorship_type === 'anonymous') return 'Autor desconocido'
  if (!agentName) return ''

  switch (authorship.authorship_type) {
    case 'attributed_to':
      return `Atribuido a ${agentName}`
    case 'workshop_of':
      return `Taller de ${agentName}`
    case 'circle_of':
      return `Círculo de ${agentName}`
    case 'school_of':
      return `Escuela de ${agentName}`
    default:
      return agentName
  }
}

async function filterBrotherhoodSourceScope(supabase, hermandad) {
  const sources = hermandad.fuentesFicha || []
  const databaseSourceIds = uuidIds(sources.map((source) => source.id))
  if (!databaseSourceIds.length) return sources

  const imageIds = uuidIds([...(hermandad.imagenes || []), ...(hermandad.antiguasTitulares || []), ...(hermandad.otrasImagenes || [])].map((item) => item.id))
  const stepIds = uuidIds((hermandad.pasos || []).map((item) => item.id))
  const heritageIds = uuidIds((hermandad.patrimonio || []).map((item) => item.id))
  const eventIds = uuidIds((hermandad.cronologia || []).map((item) => item.id))
  const entityTargetIds = uuidIds([hermandad.id, ...imageIds, ...stepIds, ...heritageIds, ...eventIds])
  const heritageUpdateIds = uuidIds((hermandad.estrenos || []).map((item) => item.id))
  const stepPhaseIds = uuidIds(
    (hermandad.pasos || []).flatMap((step) => (step.fases || []).map((phase) => phase.id))
  )
  const cultIds = uuidIds((hermandad.cultos || []).map((item) => item.id))
  const outingIds = uuidIds((hermandad.salidas || []).map((item) => item.id))
  const musicPeriodIds = uuidIds((hermandad.acompanamientoActual || []).map((item) => item.id))
  const visibleAgentIds = uuidIds([
    ...(hermandad.pasos || []).flatMap((step) => (
      (step.fases || []).flatMap((phase) => (phase.agentes || []).map((agent) => agent.id))
    )),
    ...(hermandad.patrimonio || []).flatMap((item) => (item.agentes || []).map((agent) => agent.id)),
    ...(hermandad.estrenos || []).flatMap((item) => (item.agentes || []).map((agent) => agent.id)),
  ])

  const [authorRelationsResult, interventionsResult, processionStatsResult] = await Promise.all([
    imageIds.length
      ? supabase
          .from('entity_relations')
          .select('source_entity_id')
          .in('target_entity_id', imageIds)
          .eq('relation_type', 'author_of')
          .eq('status', PUBLISHED_STATUS)
      : Promise.resolve({ data: [], error: null }),
    entityTargetIds.length
      ? supabase
          .from('heritage_interventions')
          .select('id')
          .in('target_entity_id', entityTargetIds)
          .eq('status', PUBLISHED_STATUS)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('brotherhood_procession_stats')
      .select('source_id')
      .eq('brotherhood_entity_id', hermandad.id)
      .eq('status', PUBLISHED_STATUS)
      .order('year', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  if (authorRelationsResult.error) {
    throw new Error(`No se pudo acotar las fuentes de autoría: ${authorRelationsResult.error.message}`)
  }
  if (interventionsResult.error) {
    throw new Error(`No se pudo acotar las fuentes de intervenciones: ${interventionsResult.error.message}`)
  }
  if (processionStatsResult.error) {
    throw new Error(`No se pudo acotar la fuente de datos de jornada: ${processionStatsResult.error.message}`)
  }

  const agentIds = uuidIds([
    ...visibleAgentIds,
    ...(authorRelationsResult.data || []).map((item) => item.source_entity_id),
  ])
  const interventionIds = uuidIds((interventionsResult.data || []).map((item) => item.id))
  const sourceLinksResult = await supabase
    .from('source_links')
    .select('source_id, entity_id, heritage_update_id, intervention_id, step_phase_id, cult_id, outing_id, outing_series_id, music_accompaniment_period_id')
    .in('source_id', databaseSourceIds)

  if (sourceLinksResult.error) {
    throw new Error(`No se pudieron acotar los enlaces de fuentes: ${sourceLinksResult.error.message}`)
  }

  const {
    scopedSourceIds,
    agentSourceIds,
  } = classifyBrotherhoodSourceLinks(sourceLinksResult.data || [], {
    entityTargetIds,
    heritageUpdateIds,
    interventionIds,
    stepPhaseIds,
    cultIds,
    outingIds,
    // Mantiene el contrato histórico: este segundo pase comprobaba outing_series_id
    // contra los IDs de salidas ya presentes en la ficha.
    outingSeriesTargetIds: outingIds,
    musicPeriodIds,
    agentIds,
  })

  if (processionStatsResult.data?.source_id) {
    scopedSourceIds.add(processionStatsResult.data.source_id)
  }

  return sources.filter((source) => (
    !UUID_PATTERN.test(String(source.id || ''))
    || !agentSourceIds.has(source.id)
    || scopedSourceIds.has(source.id)
  ))
}

// HC-TEMPLOS-01: el horario estructurado y los festivos son opcionales. Si la
// migración aún no está aplicada (columna o tabla inexistente) o la consulta falla,
// la ficha sigue mostrando el texto publicado sin «Hoy» ni «Abierto ahora».
const MISSING_SCHEMA_CODES = new Set(['42703', '42P01', 'PGRST204', 'PGRST205'])

function optionalResult(result, label) {
  if (!result?.error) return result?.data ?? null
  if (!MISSING_SCHEMA_CODES.has(result.error.code)) {
    console.error(`[Hilo Cofrade] ${label}`, result.error)
  }
  return null
}

async function loadTempleHoursExtras(supabase, place) {
  const { year } = madridParts()
  const from = `${year}-01-01`
  const to = `${year + 2}-01-01`
  const [hoursResult, regionalResult, localResult] = await Promise.all([
    supabase.from('places').select('opening_hours').eq('id', place.id).maybeSingle(),
    supabase
      .from('public_holidays')
      .select('holiday_date, name, scope, autonomous_community, municipality_id')
      .eq('scope', 'autonomico')
      .gte('holiday_date', from)
      .lt('holiday_date', to),
    place.municipality_id
      ? supabase
          .from('public_holidays')
          .select('holiday_date, name, scope, autonomous_community, municipality_id')
          .eq('scope', 'local')
          .eq('municipality_id', place.municipality_id)
          .gte('holiday_date', from)
          .lt('holiday_date', to)
      : Promise.resolve({ data: [], error: null }),
  ])
  return {
    hours: readOpeningHours(optionalResult(hoursResult, 'No se pudo leer el horario estructurado del templo')?.opening_hours),
    regional: optionalResult(regionalResult, 'No se pudieron leer los festivos autonómicos'),
    local: optionalResult(localResult, 'No se pudieron leer los festivos locales'),
  }
}

async function loadSeatDetail(supabase, brotherhoodId, canonicalPlaceId) {
  if (!canonicalPlaceId) return null

  const placeResult = await supabase
    .from('places')
    .select('id, municipality_id, name, slug, place_type, address, latitude, longitude, opening_hours_text, opening_hours_verified_at')
    .eq('id', canonicalPlaceId)
    .maybeSingle()

  if (placeResult.error) {
    throw new Error(`No se pudo consultar la Sede canónica: ${placeResult.error.message}`)
  }
  const place = placeResult.data
  if (!place) return null

  const [municipalityResult, sharedBrotherhoodsResult, historicalLocationsResult, templeExtras] = await Promise.all([
    place.municipality_id
      ? supabase
          .from('municipalities')
          .select('id, name, slug, province, autonomous_community, country')
          .eq('id', place.municipality_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from('brotherhoods')
      .select('entity_id, popular_name')
      .eq('canonical_see_place_id', canonicalPlaceId)
      .neq('entity_id', brotherhoodId),
    supabase
      .from('entity_locations')
      .select('id, place_id, location_type, date_from, date_from_text, date_to, date_to_text')
      .eq('entity_id', brotherhoodId)
      .eq('is_current', false)
      .eq('status', PUBLISHED_STATUS)
      .order('date_from', { ascending: false, nullsFirst: false }),
    loadTempleHoursExtras(supabase, place),
  ])

  if (municipalityResult.error) {
    throw new Error(`No se pudo consultar la Localidad de la Sede: ${municipalityResult.error.message}`)
  }
  if (sharedBrotherhoodsResult.error) {
    throw new Error(`No se pudieron consultar las Hermandades de la misma Sede: ${sharedBrotherhoodsResult.error.message}`)
  }
  if (historicalLocationsResult.error) {
    throw new Error(`No se pudo consultar el histórico de Sedes: ${historicalLocationsResult.error.message}`)
  }

  const sharedRows = sharedBrotherhoodsResult.data || []
  const sharedIds = unique(sharedRows.map((item) => item.entity_id))
  const historicalRows = historicalLocationsResult.data || []
  const historicalPlaceIds = unique(historicalRows.map((item) => item.place_id))

  const [sharedEntitiesResult, historicalPlacesResult] = await Promise.all([
    sharedIds.length
      ? supabase
          .from('entities')
          .select('id, name, slug')
          .eq('entity_type', 'brotherhood')
          .eq('status', PUBLISHED_STATUS)
          .in('id', sharedIds)
      : Promise.resolve({ data: [], error: null }),
    historicalPlaceIds.length
      ? supabase
          .from('places')
          .select('id, name, slug, place_type, address')
          .in('id', historicalPlaceIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (sharedEntitiesResult.error) {
    throw new Error(`No se pudieron resolver las Hermandades compartidas de la Sede: ${sharedEntitiesResult.error.message}`)
  }
  if (historicalPlacesResult.error) {
    throw new Error(`No se pudieron resolver las Sedes históricas: ${historicalPlacesResult.error.message}`)
  }

  const sharedNameById = new Map(sharedRows.map((item) => [item.entity_id, item.popular_name]))
  const historicalPlaceById = new Map((historicalPlacesResult.data || []).map((item) => [item.id, item]))
  const municipality = municipalityResult.data || null
  const holidayRows = templeExtras.regional === null || templeExtras.local === null
    ? null
    : [
        ...templeExtras.regional.filter((row) => municipality?.autonomous_community && row.autonomous_community === municipality.autonomous_community),
        ...templeExtras.local,
      ]

  return {
    id: place.id,
    slug: place.slug || '',
    nombre: place.name,
    tipo: place.place_type || 'Lugar de culto',
    direccion: place.address || '',
    latitud: place.latitude === null || place.latitude === undefined ? null : Number(place.latitude),
    longitud: place.longitude === null || place.longitude === undefined ? null : Number(place.longitude),
    horarioApertura: place.opening_hours_text || '',
    horarioVerificadoEn: place.opening_hours_verified_at || '',
    horario: templeExtras.hours,
    festivos: holidayRows ? buildHolidayPayload(holidayRows, { municipalityId: place.municipality_id }) : null,
    localidad: municipality?.name || '',
    provincia: municipality?.province || '',
    comunidadAutonoma: municipality?.autonomous_community || '',
    pais: municipality?.country || '',
    hermandadesCompartidas: (sharedEntitiesResult.data || []).map((entity) => ({
      id: entity.id,
      nombre: sharedNameById.get(entity.id) || entity.name,
      slug: entity.slug,
    })),
    sedesHistoricas: historicalRows
      .map((item) => {
        const historicalPlace = historicalPlaceById.get(item.place_id)
        if (!historicalPlace) return null
        return {
          id: item.id,
          nombre: historicalPlace.name,
          slug: historicalPlace.slug || '',
          tipo: historicalPlace.place_type || item.location_type || 'Sede histórica',
          direccion: historicalPlace.address || '',
          desde: item.date_from_text || item.date_from || '',
          hasta: item.date_to_text || item.date_to || '',
          relacion: item.location_type || '',
        }
      })
      .filter(Boolean),
  }
}

async function enrichBrotherhoodDisplay(hermandad) {
  if (!hermandad?.id) return hermandad

  const supabase = await createClient()
  const imageIds = unique([...(hermandad.imagenes || []), ...(hermandad.antiguasTitulares || []), ...(hermandad.otrasImagenes || [])].map((imagen) => imagen.id))
  const stepIds = unique((hermandad.pasos || []).map((paso) => paso.id))

  const [authorshipsResult, stepImagesResult, brotherhoodResult] = await Promise.all([
    imageIds.length
      ? supabase
          .from('image_authorships')
          .select('image_entity_id, agent_entity_id, authorship_type, certainty')
          .in('image_entity_id', imageIds)
          .eq('status', PUBLISHED_STATUS)
      : Promise.resolve({ data: [], error: null }),
    stepIds.length
      ? supabase
          .from('image_steps')
          .select('image_entity_id, step_entity_id, relation_type')
          .in('step_entity_id', stepIds)
          .eq('status', PUBLISHED_STATUS)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('brotherhoods')
      .select('history_text, canonical_see_place_id')
      .eq('entity_id', hermandad.id)
      .maybeSingle(),
  ])

  if (authorshipsResult.error) {
    throw new Error(`No se pudieron consultar las autorías canónicas: ${authorshipsResult.error.message}`)
  }
  if (stepImagesResult.error) {
    throw new Error(`No se pudieron consultar las imágenes procesionales: ${stepImagesResult.error.message}`)
  }
  if (brotherhoodResult.error) {
    throw new Error(`No se pudo consultar la historia de la hermandad: ${brotherhoodResult.error.message}`)
  }

  const authorships = authorshipsResult.data || []
  const stepImageLinks = stepImagesResult.data || []
  const agentIds = unique(authorships.map((item) => item.agent_entity_id))
  const stepImageIds = unique(stepImageLinks.map((item) => item.image_entity_id))

  const [agentsResult, stepImageEntitiesResult, sedeDetalle, stepImageTypesResult] = await Promise.all([
    agentIds.length
      ? supabase
          .from('entities')
          .select('id, name')
          .in('id', agentIds)
          .eq('status', PUBLISHED_STATUS)
      : Promise.resolve({ data: [], error: null }),
    stepImageIds.length
      ? supabase
          .from('entities')
          .select('id, name, slug')
          .in('id', stepImageIds)
          .eq('entity_type', 'image')
          .eq('status', PUBLISHED_STATUS)
      : Promise.resolve({ data: [], error: null }),
    loadSeatDetail(supabase, hermandad.id, brotherhoodResult.data?.canonical_see_place_id),
    stepImageIds.length
      ? supabase
          .from('images')
          .select('entity_id, image_type')
          .in('entity_id', stepImageIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (agentsResult.error) {
    throw new Error(`No se pudieron consultar los autores publicados: ${agentsResult.error.message}`)
  }
  if (stepImageEntitiesResult.error) {
    throw new Error(`No se pudieron consultar las imágenes publicadas de los pasos: ${stepImageEntitiesResult.error.message}`)
  }

  const agentById = new Map((agentsResult.data || []).map((agent) => [agent.id, agent.name]))
  const stepImageById = new Map((stepImageEntitiesResult.data || []).map((image) => [image.id, image]))
  const stepImageTypeById = new Map((stepImageTypesResult?.data || []).map((image) => [image.entity_id, image.image_type]))
  const titularImageIds = new Set((hermandad.imagenes || []).map((imagen) => imagen.id))
  const otherRelationById = new Map((hermandad.otrasImagenes || []).map((imagen) => [imagen.id, imagen.relacion]))
  const stepImageRole = (link) => {
    if (titularImageIds.has(link.image_entity_id)) return 'principal'
    const secondary = otherRelationById.get(link.image_entity_id) === 'Figura secundaria'
      || isSecondaryFigure({ stepRelationType: link.relation_type, imageType: stepImageTypeById.get(link.image_entity_id) })
    return secondary ? 'secundaria' : 'principal'
  }

  const withCanonicalAuthors = (imagen) => {
    const autoresCanonicos = unique(
      authorships
        .filter((item) => item.image_entity_id === imagen.id)
        .map((item) => formatAuthorship(item, agentById.get(item.agent_entity_id)))
    )

    return autoresCanonicos.length
      ? { ...imagen, autor: autoresCanonicos.join(' · ') }
      : imagen
  }
  const imagenes = (hermandad.imagenes || []).map(withCanonicalAuthors)
  const antiguasTitulares = (hermandad.antiguasTitulares || []).map(withCanonicalAuthors)
  const otrasImagenes = (hermandad.otrasImagenes || []).map(withCanonicalAuthors)

  const pasos = (hermandad.pasos || []).map((paso) => ({
    ...paso,
    imagenesDetalle: stepImageLinks
      .filter((link) => link.step_entity_id === paso.id)
      .map((link) => {
        const imagen = stepImageById.get(link.image_entity_id)
        return imagen ? { imagen, rol: stepImageRole(link) } : null
      })
      .filter(Boolean)
      // Principales primero; dentro de cada grupo se respeta el orden de carga.
      .sort((a, b) => (a.rol === b.rol ? 0 : a.rol === 'principal' ? -1 : 1))
      .map(({ imagen, rol }) => ({
        id: imagen.id,
        nombre: imagen.name,
        slug: imagen.slug,
        rol,
        fichaDisponible: Boolean(imagen.slug),
      })),
  }))

  const historyText = brotherhoodResult.data?.history_text?.trim() || ''
  const historia = historyText || (
    hermandad.historia && hermandad.historia !== hermandad.resumen
      ? hermandad.historia
      : ''
  )

  return {
    ...hermandad,
    imagenes,
    antiguasTitulares,
    otrasImagenes,
    pasos,
    historia,
    sedeDetalle,
  }
}

export async function getHermandadPageBySlug(slug) {
  const baseHermandad = await getBaseHermandadPageBySlug(slug)
  if (!baseHermandad) return baseHermandad

  const supabase = createClient()
  const hermandad = {
    ...baseHermandad,
    patrimonio: withoutMusicalHeritage(baseHermandad.patrimonio),
    salidas: withoutDuplicateRecurringOutings(baseHermandad.salidas),
    habitos: (baseHermandad.habitos || []).map((habit) => ({
      ...habit,
      imagenPath: resolveHiloMediaReference(supabase, habit.imagenPath),
    })),
  }
  const [fuentesFicha, display] = await Promise.all([
    filterBrotherhoodSourceScope(supabase, baseHermandad).catch((error) => {
      console.error('[Hilo Cofrade] No se pudo acotar el ámbito de fuentes de la hermandad', {
        slug,
        error: error instanceof Error ? error.message : String(error),
      })
      return baseHermandad.fuentesFicha || []
    }),
    enrichBrotherhoodDisplay(hermandad).catch((error) => {
      console.error('[Hilo Cofrade] No se pudo completar la vista relacional de la hermandad', {
        slug,
        error: error instanceof Error ? error.message : String(error),
      })
      return hermandad
    }),
  ])

  return { ...display, fuentesFicha }
}
