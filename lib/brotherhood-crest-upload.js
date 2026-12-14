// Escudo de una Hermandad subido desde la web con la sesión del Panel
// (#escudos-front). Reglas puras, compartibles y comprobables sin servidor:
// mismos formatos y misma carpeta que el editor de escudos del Panel
// (app/panel/(protected)/hermandades/[id]/crest-actions.js), para que los dos
// caminos guarden exactamente lo mismo.

export const CREST_TYPES = new Map([
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/svg+xml', 'svg'],
])
export const CREST_MAX_BYTES = 10 * 1024 * 1024
// Por debajo de este lado mayor, un escudo raster se ve borroso en la cabecera
// de escritorio (178 × 202 px a doble densidad) y en las tarjetas.
export const CREST_MIN_EDGE = 600

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const FILE_PATTERN = new RegExp(`^${UUID}\\.(png|webp|svg)$`, 'i')

export function crestExtension(fileType = '') {
  return CREST_TYPES.get(String(fileType)) || ''
}

export function crestStorageRoot(brotherhoodId) {
  return `hermandades/${brotherhoodId}/escudo`
}

export function crestUploadMetadata({ fileName = '', fileType = '', fileSize = 0 } = {}) {
  const name = String(fileName || '').trim().slice(0, 255)
  const type = String(fileType || '').trim()
  const size = Number(fileSize)
  const extension = crestExtension(type)
  if (!name) throw new Error('No se pudo identificar el escudo seleccionado.')
  if (!extension) throw new Error('El escudo debe ser PNG, WEBP o SVG.')
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('No se pudo comprobar el tamaño del escudo.')
  if (size > CREST_MAX_BYTES) throw new Error('El escudo no puede superar 10 MB.')
  return { fileName: name, fileType: type, fileSize: size, extension }
}

// La ruta firmada tiene que ser un archivo nuevo dentro de la carpeta del
// escudo de esta Hermandad y con la extensión de su formato.
export function assertCrestStoragePath(storagePath, { brotherhoodId, extension }) {
  const path = String(storagePath || '')
  const prefix = `${crestStorageRoot(brotherhoodId)}/`
  const fileName = path.startsWith(prefix) ? path.slice(prefix.length) : ''
  const match = fileName.match(FILE_PATTERN)
  if (!path || path.startsWith('/') || path.includes('..') || !match) {
    throw new Error('La ruta temporal del escudo no pertenece a esta Hermandad.')
  }
  if (match[1].toLowerCase() !== extension) throw new Error('El formato del escudo no coincide con la ruta temporal.')
  return path
}

// Mismos criterios que el Panel: un SVG limpio y autocontenido, sin código ni
// recursos externos. Devuelve el motivo del rechazo o '' si es seguro.
const UNSAFE_SVG = [
  /<\s*(?:script|foreignObject|iframe|object|embed)\b/i,
  /\son[a-z]+\s*=/i,
  /javascript\s*:/i,
  /<!\s*(?:DOCTYPE|ENTITY)\b/i,
  /(?:href|xlink:href)\s*=\s*["']\s*(?:https?:|\/\/|data:)/i,
  /url\(\s*["']?\s*(?:https?:|\/\/|javascript:|data:)/i,
]

export function unsafeSvgReason(source = '') {
  const text = String(source || '')
  if (!/<svg(?:\s|>)/i.test(text)) return 'El archivo SVG no contiene un gráfico vectorial válido.'
  if (UNSAFE_SVG.some((pattern) => pattern.test(text))) {
    return 'El SVG incluye contenido externo o código no permitido. Exporta un SVG limpio y autocontenido.'
  }
  return ''
}

// Aviso suave (no bloquea): escudo raster pequeño o con fondo opaco no se
// puede saber aquí, pero el tamaño sí.
export function crestSizeAdvice({ fileType = '', width, height } = {}) {
  if (fileType === 'image/svg+xml') return ''
  const longest = Math.max(Number(width) || 0, Number(height) || 0)
  if (!longest || longest >= CREST_MIN_EDGE) return ''
  return `Es pequeño (${longest} px): se verá borroso. Mejor 1000 px o más, o SVG.`
}

export function defaultCrestAlt(name = '') {
  const clean = String(name || '').trim()
  return clean ? `Escudo de ${clean}` : 'Escudo de la Hermandad'
}
