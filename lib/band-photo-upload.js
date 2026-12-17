// Logotipo y foto principal de una Banda subidos desde la web con la sesión
// del Panel (#bandas-lapiz). Reglas puras, comprobables sin servidor: misma
// carpeta que el editor multimedia del Panel
// (app/panel/(protected)/bandas/[id]/multimedia/actions.js), para que los dos
// caminos guarden lo mismo: bandas/{id}/logo/ y bandas/{id}/hero/.

// El logotipo se sube tal cual (sin recomprimir: conserva la transparencia).
// Además de los formatos del Panel, admite SVG limpio, como los escudos.
export const BAND_LOGO_TYPES = new Map([
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/jpeg', 'jpg'],
  ['image/svg+xml', 'svg'],
])
// La foto, los mismos formatos que el Panel (PANEL_IMAGE_TYPES, que es solo de
// servidor: aquí se repiten para poder usarlos también en la hoja).
export const BAND_PHOTO_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/avif', 'avif'],
])
export const BAND_MEDIA_MAX_BYTES = 10 * 1024 * 1024
export const BAND_MEDIA_KINDS = ['logo', 'hero']

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function assertBandSlug(slug) {
  const value = String(slug || '').trim()
  if (!value || value.length > 160 || !SLUG_PATTERN.test(value)) throw new Error('Banda no válida.')
  return value
}

function assertKind(kind) {
  if (!BAND_MEDIA_KINDS.includes(kind)) throw new Error('Tipo de imagen de Banda no válido.')
  return kind
}

export function bandStorageRoot(bandId, kind) {
  return `bandas/${bandId}/${assertKind(kind)}`
}

export function bandUploadMetadata(kind, { fileName = '', fileType = '', fileSize = 0 } = {}) {
  const types = assertKind(kind) === 'logo' ? BAND_LOGO_TYPES : BAND_PHOTO_TYPES
  const label = kind === 'logo' ? 'el logotipo' : 'la foto'
  const name = String(fileName || '').trim().slice(0, 255)
  const type = String(fileType || '').trim()
  const size = Number(fileSize)
  const extension = types.get(type) || ''
  if (!name) throw new Error(kind === 'logo' ? 'No se pudo identificar el logotipo seleccionado.' : 'No se pudo identificar la foto seleccionada.')
  if (!extension) throw new Error(kind === 'logo' ? 'El logotipo debe ser PNG, WEBP, JPG o SVG.' : 'Formato no admitido. Usa JPG, PNG, WEBP, GIF o AVIF.')
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error(`No se pudo comprobar el tamaño de ${label}.`)
  if (size > BAND_MEDIA_MAX_BYTES) throw new Error(`${kind === 'logo' ? 'El logotipo' : 'La foto'} no puede superar 10 MB.`)
  return { fileName: name, fileType: type, fileSize: size, extension }
}

// La ruta firmada tiene que ser un archivo nuevo dentro de la carpeta de esta
// Banda y de este tipo, con la extensión de su formato.
export function assertBandStoragePath(storagePath, { bandId, kind, extension }) {
  const path = String(storagePath || '')
  const prefix = `${bandStorageRoot(bandId, kind)}/`
  const fileName = path.startsWith(prefix) ? path.slice(prefix.length) : ''
  const match = fileName.match(new RegExp(`^${UUID}\\.([a-z0-9]+)$`, 'i'))
  if (!path || path.startsWith('/') || path.includes('..') || !match) {
    throw new Error('La ruta temporal de la imagen no pertenece a esta Banda.')
  }
  if (match[1].toLowerCase() !== extension) throw new Error('El formato de la imagen no coincide con la ruta temporal.')
  return path
}

export function defaultBandLogoAlt(name = '') {
  const clean = String(name || '').trim()
  return clean ? `Logotipo de ${clean}` : 'Logotipo de la Banda'
}

export function defaultBandPhotoAlt(name = '') {
  const clean = String(name || '').trim()
  return clean ? `Fotografía de ${clean}` : 'Fotografía de la Banda'
}
