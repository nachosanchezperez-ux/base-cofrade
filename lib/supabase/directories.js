import 'server-only'

import { unstable_cache } from 'next/cache'
import { getPublishedEntityCoverMediaMap } from '@/lib/supabase/entity-media'
import { filterPublicPageEntities } from '@/lib/supabase/public-entity-page'
import { isMissingPublicSupabaseConfig, publicErrorMessage } from '@/lib/supabase/public-error'
import { createPublicClient } from '@/lib/supabase/public'
import { selectAllRows } from '@/lib/supabase/query-all'

function assertRows(result, label) { if (result.error) throw new Error(`${label}: ${result.error.message}`); return result.data || [] }
function unique(values) { return [...new Set(values.filter(Boolean))] }
function currentRelation(items = []) { return items.find((item) => item.is_current) || items[0] || null }
function relationMap(rows, key) { return rows.reduce((map, row) => { const id = row[key]; if (!id) return map; const current = map.get(id) || []; current.push(row); map.set(id, current); return map }, new Map()) }
function publicMunicipality(value = '') { return value === 'Sevilla' ? 'Sevilla capital' : value }
function publicImageType(value = '') {
  const type = value || 'Imagen'
  const normalized = type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[·-]+/g, ' ').replace(/\s+/g, ' ').toLowerCase().trim()
  return ['virgen gloria', 'virgen gloriosa', 'virgen de gloria'].includes(normalized) ? 'Virgen de Gloria' : type
}
async function commonContext(supabase) {
  const [entitiesResult, brotherhoodsResult, municipalitiesResult] = await Promise.all([
    selectAllRows(() => supabase.from('entities').select('id, entity_type, name, slug').in('entity_type', ['brotherhood', 'agent']).eq('status', 'published')),
    selectAllRows(() => supabase.from('brotherhoods').select('entity_id, municipality_id'), { tieBreaker: 'entity_id' }), supabase.from('municipalities').select('id, name, slug'),
  ])
  const entities = assertRows(entitiesResult, 'No se pudieron consultar las entidades relacionadas')
  const brotherhoods = assertRows(brotherhoodsResult, 'No se pudieron consultar las hermandades del directorio')
  const municipalities = assertRows(municipalitiesResult, 'No se pudieron consultar las localidades del directorio')
  return { entityById: new Map(entities.map((item) => [item.id, item])), brotherhoodById: new Map(brotherhoods.map((item) => [item.entity_id, item])), municipalityById: new Map(municipalities.map((item) => [item.id, item])) }
}

async function loadImagesDirectory() {
  try {
    const supabase = createPublicClient()
    const [entitiesResult, imagesResult, historyResult, locationsResult, authorshipsResult, legacyAuthorsResult, context] = await Promise.all([
      selectAllRows(() => supabase.from('entities').select('id, name, slug, summary').eq('entity_type', 'image').eq('status', 'published').not('slug', 'is', null).order('name')),
      selectAllRows(() => supabase.from('images').select('entity_id, image_type, execution_date, execution_date_text, material, technique, current_condition, description'), { tieBreaker: 'entity_id' }),
      // Vistas que se acercan a las 1.000 filas de PostgREST: siempre por páginas.
      selectAllRows(() => supabase.from('image_brotherhood_history').select('*'), { tieBreaker: 'relation_id' }), supabase.from('current_image_locations').select('*'), selectAllRows(() => supabase.from('image_authorship_details').select('*')),
      selectAllRows(() => supabase.from('entity_relations').select('source_entity_id, target_entity_id, relation_type').eq('relation_type', 'author_of').eq('status', 'published')), commonContext(supabase),
    ])
    const entities = assertRows(entitiesResult, 'No se pudieron consultar las imágenes publicadas'), images = assertRows(imagesResult, 'No se pudieron consultar los datos de las imágenes'), history = assertRows(historyResult, 'No se pudo consultar la relación de imágenes y hermandades'), locations = assertRows(locationsResult, 'No se pudieron consultar las ubicaciones de las imágenes'), authorships = assertRows(authorshipsResult, 'No se pudieron consultar las autorías de las imágenes'), legacyAuthors = assertRows(legacyAuthorsResult, 'No se pudieron consultar las autorías heredadas')
    const coverMediaByEntity = await getPublishedEntityCoverMediaMap(entities.map((item) => item.id)), imageById = new Map(images.map((item) => [item.entity_id, item])), historyByImage = relationMap(history, 'image_entity_id'), locationByImage = new Map(locations.map((item) => [item.image_entity_id, item])), authorshipByImage = relationMap(authorships, 'image_entity_id'), legacyByImage = relationMap(legacyAuthors, 'target_entity_id')
    return filterPublicPageEntities(entities, images).map((entity) => {
      const image = imageById.get(entity.id) || {}, brotherhoodRelation = currentRelation(historyByImage.get(entity.id)), brotherhoodEntity = context.entityById.get(brotherhoodRelation?.brotherhood_entity_id), brotherhoodRow = context.brotherhoodById.get(brotherhoodRelation?.brotherhood_entity_id), brotherhoodMunicipality = context.municipalityById.get(brotherhoodRow?.municipality_id), location = locationByImage.get(entity.id)
      const documentedAuthors = (authorshipByImage.get(entity.id) || []).map((item) => ({ name: item.agent_name, slug: context.entityById.get(item.agent_entity_id)?.slug || '', type: item.authorship_type })), inheritedAuthors = (legacyByImage.get(entity.id) || []).map((item) => { const author = context.entityById.get(item.source_entity_id); return author ? { name: author.name, slug: author.slug || '', type: 'author' } : null }).filter(Boolean), authors = [...documentedAuthors]
      for (const author of inheritedAuthors) if (!authors.some((item) => item.name === author.name)) authors.push(author)
      const municipality = publicMunicipality(location?.municipality_name || brotherhoodMunicipality?.name || ''), coverMedia = coverMediaByEntity.get(entity.id)
      return { id: entity.id, slug: entity.slug, name: entity.name, href: `/imagenes/${entity.slug}`, summary: entity.summary || image.description || '', type: publicImageType(image.image_type), date: image.execution_date_text || image.execution_date || '', material: image.material || '', technique: image.technique || '', condition: image.current_condition || '', brotherhoodName: brotherhoodEntity?.name || brotherhoodRelation?.brotherhood_name || '', brotherhoodSlug: brotherhoodEntity?.slug || '', municipality, municipalitySlug: location?.municipality_id ? context.municipalityById.get(location.municipality_id)?.slug || '' : brotherhoodMunicipality?.slug || '', place: location?.place_name || '', authors, authorNames: unique(authors.map((item) => item.name)), coverPath: coverMedia?.path || '', coverAlt: coverMedia?.alt || '', coverCredit: coverMedia?.credit || '' }
    })
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar el directorio de imágenes', { error: publicErrorMessage(error) })
    throw error instanceof Error ? error : new Error(publicErrorMessage(error))
  }
}

async function loadStepsDirectory() {
  try {
    const supabase = createPublicClient()
    const [entitiesResult, stepsResult, historyResult, imageHistoryResult, phasesResult, context] = await Promise.all([
      selectAllRows(() => supabase.from('entities').select('id, name, slug, summary').eq('entity_type', 'step').eq('status', 'published').not('slug', 'is', null).order('name')),
      selectAllRows(() => supabase.from('steps').select('entity_id, step_type, style, materials, execution_date_text, current_condition, description'), { tieBreaker: 'entity_id' }), selectAllRows(() => supabase.from('step_brotherhood_history').select('*'), { tieBreaker: 'relation_id' }), selectAllRows(() => supabase.from('step_image_history').select('*'), { tieBreaker: 'relation_id' }), supabase.from('step_phase_details').select('*'), commonContext(supabase),
    ])
    const entities = assertRows(entitiesResult, 'No se pudieron consultar los pasos publicados'), steps = assertRows(stepsResult, 'No se pudieron consultar los datos de los pasos'), history = assertRows(historyResult, 'No se pudo consultar la relación de pasos y hermandades'), imageHistory = assertRows(imageHistoryResult, 'No se pudieron consultar las imágenes de los pasos'), phases = assertRows(phasesResult, 'No se pudieron consultar los autores y talleres de los pasos'), coverMediaByEntity = await getPublishedEntityCoverMediaMap(entities.map((item) => item.id)), stepById = new Map(steps.map((item) => [item.entity_id, item])), historyByStep = relationMap(history, 'step_entity_id'), imagesByStep = relationMap(imageHistory, 'step_entity_id'), phasesByStep = relationMap(phases, 'step_entity_id')
    return filterPublicPageEntities(entities, steps).map((entity) => {
      const step = stepById.get(entity.id) || {}, brotherhoodRelation = currentRelation(historyByStep.get(entity.id)), brotherhoodEntity = context.entityById.get(brotherhoodRelation?.brotherhood_entity_id), brotherhoodRow = context.brotherhoodById.get(brotherhoodRelation?.brotherhood_entity_id), municipality = context.municipalityById.get(brotherhoodRow?.municipality_id), imageRelations = (imagesByStep.get(entity.id) || []).filter((item) => item.is_current !== false), phaseRelations = phasesByStep.get(entity.id) || [], agents = unique(phaseRelations.map((item) => item.agent_name)), disciplines = unique(phaseRelations.map((item) => item.discipline)), coverMedia = coverMediaByEntity.get(entity.id)
      return { id: entity.id, slug: entity.slug, name: entity.name, href: `/pasos/${entity.slug}`, summary: entity.summary || step.description || '', type: step.step_type || 'Paso procesional', style: step.style || '', materials: step.materials || '', date: step.execution_date_text || '', condition: step.current_condition || '', brotherhoodName: brotherhoodEntity?.name || brotherhoodRelation?.brotherhood_name || '', brotherhoodSlug: brotherhoodEntity?.slug || '', municipality: publicMunicipality(municipality?.name || ''), municipalitySlug: municipality?.slug || '', imageNames: unique(imageRelations.map((item) => item.image_name)), authors: agents.map((name) => ({ name })), authorNames: agents, disciplines, coverPath: coverMedia?.path || '', coverAlt: coverMedia?.alt || '', coverCredit: coverMedia?.credit || '' }
    })
  } catch (error) {
    console.error('[Hilo Cofrade] No se pudo cargar el directorio de pasos', { error: publicErrorMessage(error) })
    throw error instanceof Error ? error : new Error(publicErrorMessage(error))
  }
}

const getCachedImagesDirectory = unstable_cache(
  loadImagesDirectory,
  ['hilo-cofrade-public-images-directory-v4'],
  { revalidate: 900, tags: ['public-images-directory'] }
)

const getCachedStepsDirectory = unstable_cache(
  loadStepsDirectory,
  ['hilo-cofrade-public-steps-directory-v3'],
  { revalidate: 900, tags: ['public-steps-directory'] }
)

export async function getImagesDirectory({ throwOnError = false } = {}) {
  try {
    return await getCachedImagesDirectory()
  } catch (error) {
    if (isMissingPublicSupabaseConfig(error)) return []
    if (throwOnError) throw error
    return []
  }
}

export async function getStepsDirectory({ throwOnError = false } = {}) {
  try {
    return await getCachedStepsDirectory()
  } catch (error) {
    if (isMissingPublicSupabaseConfig(error)) return []
    if (throwOnError) throw error
    return []
  }
}
