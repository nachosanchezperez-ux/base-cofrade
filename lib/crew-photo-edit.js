// Edición rápida de la foto de una igualá desde el Panel (#igualas-foto-movil).
// Módulo puro (node --test): decide a qué fichas se vincula una foto, con qué
// encuadre y si se reutiliza un enlace existente, sin tocar Supabase.
//
// Una sola subida, dos usos: la foto del Paso queda como portada del Paso (la
// heredan todas sus convocatorias, su ficha y la de la Hermandad) y como
// portada de esta convocatoria. Un cartel solo pertenece a la convocatoria.
// Nunca se duplica el archivo: un único media_asset con varias relaciones en
// entity_media. Las portadas anteriores siguen en la galería (is_cover=false).

export const CREW_PHOTO_MODES = Object.freeze({
  step: 'Foto del paso',
  poster: 'Cartel',
  event: 'Solo esta convocatoria',
})

export const CREW_PHOTO_RIGHTS = Object.freeze({
  authorized: 'Autorizada',
  owned: 'Propia',
})

// Relaciones que no se reconvierten en portada: la portada de Hermandad y los
// logotipos tienen su propio uso.
const RESERVED_RELATIONS = new Set(['hero', 'logo'])
const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/i

export function isUuid(value) {
  return UUID_PATTERN.test(String(value || ''))
}

export function normalizeCrewPhotoMode(value, { hasSteps = true } = {}) {
  const mode = String(value || '').trim()
  if (!Object.hasOwn(CREW_PHOTO_MODES, mode)) throw new Error('Indica si es una foto del paso o un cartel.')
  if (mode === 'step' && !hasSteps) throw new Error('Esta convocatoria no tiene Pasos vinculados: súbela como cartel o como foto de la convocatoria.')
  return mode
}

// Fichas que reciben la foto como portada. stepIds: Pasos vigentes de la
// convocatoria; el Paso elegido debe estar entre ellos.
export function crewPhotoTargets({ mode, eventId, stepId = '', stepIds = [] } = {}) {
  if (!eventId) throw new Error('Falta la convocatoria.')
  if (mode !== 'step') return [{ entityId: eventId, role: 'event' }]
  const candidates = [...new Set(stepIds.filter(Boolean))]
  const chosen = stepId || (candidates.length === 1 ? candidates[0] : '')
  if (!chosen) throw new Error('Elige a qué Paso corresponde la foto.')
  if (!candidates.includes(chosen)) throw new Error('El Paso elegido no pertenece a esta convocatoria.')
  return [{ entityId: chosen, role: 'step' }, { entityId: eventId, role: 'event' }]
}

function percent(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 50
  return Math.round(Math.min(100, Math.max(0, number)) * 10) / 10
}

// Encuadre: el punto que se toca en la vista previa se aplica a móvil (3:2) y
// PC (4:3). Un cartel se ve entero, sin recortar.
export function crewPhotoFraming({ mode, focusX = 50, focusY = 50 } = {}) {
  if (mode === 'poster') {
    return { fit_mode: 'contain', focus_x: 50, focus_y: 50, mobile_focus_x: null, mobile_focus_y: null }
  }
  const x = percent(focusX)
  const y = percent(focusY)
  return { fit_mode: 'cover', focus_x: x, focus_y: y, mobile_focus_x: x, mobile_focus_y: y }
}

// links: filas de entity_media de UNA ficha. Si el archivo ya está enlazado a
// esa ficha, se reutiliza la relación; si no, se crea una «cover» nueva.
// previousCoverIds: portadas que pasan a la galería.
export function planCoverLink(links = [], { mediaAssetId } = {}) {
  const sameAsset = links.filter((link) => link.media_asset_id === mediaAssetId && !RESERVED_RELATIONS.has(link.relation_type))
  const reuse = sameAsset.find((link) => link.relation_type === 'cover') || sameAsset[0] || null
  const previousCoverIds = links
    .filter((link) => link.is_cover && link.id !== reuse?.id)
    .map((link) => link.id)
  return reuse
    ? { action: 'update', linkId: reuse.id, wasCover: Boolean(reuse.is_cover), previousCoverIds }
    : { action: 'insert', linkId: null, wasCover: false, previousCoverIds }
}

export function crewPhotoStorageRoot({ mode, eventId, stepId = '' } = {}) {
  return mode === 'step' && stepId ? stepId : eventId
}

export function assertCrewPhotoStoragePath(storagePath = '', root = '', extension = '') {
  const path = String(storagePath || '')
  const prefix = `${root}/`
  const fileName = path.startsWith(prefix) ? path.slice(prefix.length) : ''
  if (!root || path.includes('..') || path.startsWith('/')) throw new Error('La ruta temporal de la imagen no es válida.')
  const match = fileName.match(FILE_PATTERN)
  if (!match) throw new Error('La ruta temporal de la imagen no pertenece a esta convocatoria.')
  if (extension && match[1].toLowerCase() !== extension) throw new Error('El formato de la imagen no coincide con la ruta temporal.')
  return path
}

// Texto alternativo por defecto, editable en «Más datos».
export function defaultCrewPhotoAlt({ mode, stepName = '', eventName = '', brotherhoodName = '' } = {}) {
  const of = brotherhoodName ? ` · ${brotherhoodName}` : ''
  if (mode === 'step' && stepName) return `${stepName}${of}`
  if (mode === 'poster') return `Cartel: ${eventName}`.trim()
  return eventName || stepName
}

export function imageDimension(value) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number > 0 && number <= 20000 ? number : null
}

// Misma foto en varias convocatorias (#igualas-foto-replica): si una igualá
// enseña una foto que también es la portada propia de otras igualás o ensayos
// de la Hermandad, al cambiarla (o reencuadrarla) se cambia en todas.
//
// Fotos que la convocatoria enseñaba antes del cambio: la suya propia y, si se
// guarda como foto del Paso, la portada anterior de ese Paso.
export function crewPhotoPreviousAssets({ mode, eventId, stepId = '', covers = {} } = {}) {
  const ids = [covers?.[eventId]?.mediaAssetId]
  if (mode === 'step' && stepId) ids.push(covers?.[stepId]?.mediaAssetId)
  return [...new Set(ids.filter(Boolean))]
}

export const CREW_PHOTO_SIBLING_LIMIT = 60

// links: portadas (entity_media con is_cover) que usan esas fotos. events:
// filas de events (entity_id, event_category, brotherhood_entity_id) de esas
// fichas, ya sin archivadas. Solo igualás y ensayos de la misma Hermandad,
// nunca la propia ni otras fichas (Pasos, imágenes, cultos).
export function crewPhotoSiblings({ links = [], events = [], eventId, brotherhoodId, limit = CREW_PHOTO_SIBLING_LIMIT } = {}) {
  if (!eventId || !brotherhoodId) return []
  const covered = new Set(links.filter((link) => link?.is_cover && link.entity_id && link.entity_id !== eventId).map((link) => link.entity_id))
  return [...new Set(events
    .filter((event) => covered.has(event.entity_id))
    .filter((event) => event.event_category === 'crew_call' && event.brotherhood_entity_id === brotherhoodId)
    .map((event) => event.entity_id))]
    .slice(0, limit)
}
