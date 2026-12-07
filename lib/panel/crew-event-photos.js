import 'server-only'

import { shortCrewStepName } from '@/lib/crew-directory-view'
import { titularCandidatesByStep } from '@/lib/crew-event-photo'
import { attachCrewEventPhotos } from '@/lib/supabase/crew-event-photos'
import { loadPublicRowsInBatches } from '@/lib/supabase/public-query-batches'

// Fotos de igualás en el Panel (#igualas-foto-movil). Mismo criterio que la web
// (lib/crew-event-photo.js) con el cliente autenticado, para que el listado
// enseñe la foto que verá el público, también en convocatorias en borrador.

const PUBLIC_RIGHTS = ['owned', 'authorized', 'licensed', 'public_domain']
const GALLERY_LIMIT = 36

function mediaUrl(supabase, storagePath = '') {
  if (!storagePath || storagePath.startsWith('/') || /^https?:\/\//i.test(storagePath)) return storagePath
  return supabase.storage.from('hilo-media').getPublicUrl(storagePath).data.publicUrl
}

function compactPhoto(photo) {
  if (!photo?.path) return null
  return {
    path: photo.path,
    alt: photo.alt || '',
    credit: photo.credit || '',
    fit: photo.fit || 'cover',
    position: photo.position || '50% 50%',
    mobilePosition: photo.mobilePosition || photo.position || '50% 50%',
    source: photo.source,
    name: photo.name || '',
  }
}

async function loadSteps(supabase, eventIds) {
  const links = await loadPublicRowsInBatches(
    eventIds,
    (batch) => supabase
      .from('crew_event_steps')
      .select('event_entity_id, step_entity_id, is_primary, sort_order')
      .in('event_entity_id', batch)
      .neq('status', 'archived')
      .order('sort_order'),
    'No se pudieron cargar los Pasos de las convocatorias',
  )
  const stepIds = [...new Set(links.map((link) => link.step_entity_id).filter(Boolean))]
  const entities = await loadPublicRowsInBatches(
    stepIds,
    (batch) => supabase.from('entities').select('id, name, slug').in('id', batch),
    'No se pudieron cargar los nombres de los Pasos',
  )
  const entityById = new Map(entities.map((item) => [item.id, item]))
  const byEvent = new Map()
  for (const link of links) {
    const entity = entityById.get(link.step_entity_id)
    if (!entity) continue
    const list = byEvent.get(link.event_entity_id) || []
    list.push({ id: entity.id, name: entity.name, slug: entity.slug || '', shortName: shortCrewStepName(entity.name), isPrimary: Boolean(link.is_primary) })
    byEvent.set(link.event_entity_id, list)
  }
  return byEvent
}

async function loadCrests(supabase, brotherhoodIds) {
  const rows = await loadPublicRowsInBatches(
    brotherhoodIds,
    (batch) => supabase.from('brotherhoods').select('entity_id, crest_path').in('entity_id', batch),
    'No se pudieron cargar los escudos',
  )
  return new Map(rows.filter((row) => row.crest_path).map((row) => [row.entity_id, mediaUrl(supabase, row.crest_path)]))
}

// items: filas de getPanelCrewEvents. Añade a cada una `photo` (o null),
// `crestPath` y `stepCount`. Si algo falla, el listado sigue sin fotos.
export async function withPanelCrewEventPhotos(supabase, items = []) {
  if (!items.length) return items
  try {
    const eventIds = items.map((item) => item.id)
    const [stepsByEvent, crests] = await Promise.all([
      loadSteps(supabase, eventIds),
      loadCrests(supabase, [...new Set(items.map((item) => item.event?.brotherhood_entity_id).filter(Boolean))]),
    ])
    const events = items.map((item) => ({ id: item.id, title: item.name, steps: stepsByEvent.get(item.id) || [] }))
    const withPhotos = await attachCrewEventPhotos(events, { client: supabase })
    const photoById = new Map(withPhotos.map((event) => [event.id, compactPhoto(event.photo)]))
    return items.map((item) => ({
      ...item,
      photo: photoById.get(item.id) || null,
      crestPath: crests.get(item.event?.brotherhood_entity_id) || '',
      stepCount: (stepsByEvent.get(item.id) || []).length,
    }))
  } catch (error) {
    console.error('[Hilo Cofrade] Fotos de igualás no disponibles en el Panel', error)
    return items.map((item) => ({ ...item, photo: null, crestPath: '', stepCount: 0 }))
  }
}

function rows(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.message}`)
  return result.data || []
}

// Todo lo que necesita la hoja de edición de UNA convocatoria: sus Pasos, la
// foto actual, la portada vigente de cada ficha (con su encuadre) y las fotos
// ya archivadas que pueden reutilizarse sin volver a subirlas.
export async function getCrewEventPhotoContext(supabase, eventId) {
  const [entityResult, eventResult] = await Promise.all([
    supabase.from('entities').select('id, name, slug, status').eq('id', eventId).eq('entity_type', 'event').maybeSingle(),
    supabase.from('events').select('entity_id, brotherhood_entity_id').eq('entity_id', eventId).eq('event_category', 'crew_call').maybeSingle(),
  ])
  if (entityResult.error) throw new Error(`No se pudo cargar la convocatoria: ${entityResult.error.message}`)
  if (eventResult.error) throw new Error(`No se pudo cargar la convocatoria: ${eventResult.error.message}`)
  if (!entityResult.data || !eventResult.data) return null
  const entity = entityResult.data
  const brotherhoodId = eventResult.data.brotherhood_entity_id

  const [stepsByEvent, brotherhoodResult] = await Promise.all([
    loadSteps(supabase, [eventId]),
    brotherhoodId
      ? supabase.from('entities').select('id, name, slug').eq('id', brotherhoodId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  const steps = stepsByEvent.get(eventId) || []
  const stepIds = steps.map((step) => step.id)

  const imageLinks = stepIds.length
    ? rows(await supabase.from('image_steps').select('image_entity_id, step_entity_id, relation_type').in('step_entity_id', stepIds).is('date_to', null).neq('status', 'archived'), 'No se pudieron cargar las imágenes de los Pasos')
    : []
  const titularIds = [...new Set([...titularCandidatesByStep(imageLinks).values()].flat().map((item) => item.id))]

  const ownerIds = [...new Set([eventId, ...stepIds, ...titularIds, brotherhoodId].filter(Boolean))]
  const [owners, links] = await Promise.all([
    rows(await supabase.from('entities').select('id, name, entity_type').in('id', ownerIds), 'No se pudieron cargar las fichas relacionadas'),
    rows(await supabase.from('entity_media').select('id, entity_id, media_asset_id, relation_type, is_cover, focus_x, focus_y, mobile_focus_x, mobile_focus_y, fit_mode').in('entity_id', ownerIds), 'No se pudo cargar la multimedia relacionada'),
  ])
  const ownerName = new Map(owners.map((item) => [item.id, item.entity_type === 'step' ? shortCrewStepName(item.name) : item.name]))
  const assetIds = [...new Set(links.map((link) => link.media_asset_id))]
  const assets = assetIds.length
    ? await loadPublicRowsInBatches(
        assetIds,
        (batch) => supabase
          .from('media_assets')
          .select('id, storage_path, alt_text, author_name, rights_status, width_px, height_px, created_at')
          .in('id', batch)
          .eq('media_type', 'image')
          .in('rights_status', PUBLIC_RIGHTS),
        'No se pudieron cargar las fotografías archivadas',
      )
    : []
  const assetById = new Map(assets.map((asset) => [asset.id, asset]))

  // Portada vigente de la convocatoria y de cada Paso: preselecciona el modo,
  // el Paso y el encuadre al abrir la hoja.
  const covers = {}
  for (const link of links) {
    if (!link.is_cover || ![eventId, ...stepIds].includes(link.entity_id)) continue
    covers[link.entity_id] = {
      mediaAssetId: link.media_asset_id,
      focusX: Number(link.mobile_focus_x ?? link.focus_x ?? 50),
      focusY: Number(link.mobile_focus_y ?? link.focus_y ?? 50),
      fitMode: link.fit_mode || 'auto',
    }
  }

  const gallery = new Map()
  for (const link of links) {
    const asset = assetById.get(link.media_asset_id)
    if (!asset || ['logo'].includes(link.relation_type)) continue
    const item = gallery.get(asset.id) || {
      id: asset.id,
      url: mediaUrl(supabase, asset.storage_path),
      alt: asset.alt_text || '',
      author: asset.author_name || '',
      width: asset.width_px || null,
      height: asset.height_px || null,
      createdAt: asset.created_at || '',
      usedIn: [],
    }
    const label = link.entity_id === eventId ? 'Esta convocatoria' : ownerName.get(link.entity_id)
    if (label && !item.usedIn.includes(label)) item.usedIn.push(label)
    gallery.set(asset.id, item)
  }

  const [current] = await attachCrewEventPhotos([{ id: eventId, title: entity.name, steps }], { client: supabase })

  return {
    event: { id: eventId, name: entity.name, slug: entity.slug || '', status: entity.status },
    brotherhood: brotherhoodResult.data ? { id: brotherhoodResult.data.id, name: brotherhoodResult.data.name, slug: brotherhoodResult.data.slug || '' } : null,
    steps: steps.map(({ id, name, shortName, isPrimary }) => ({ id, name, shortName, isPrimary })),
    covers,
    photo: compactPhoto(current?.photo),
    gallery: [...gallery.values()]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, GALLERY_LIMIT),
  }
}
