// Prepara los adjuntos en el propio móvil antes de enviarlos.
//
// Vercel rechaza peticiones de más de 4,5 MB, y una foto de móvil ocupa entre
// 3 y 8 MB. Las fotos se reducen a 2.560 px en JPEG (también se quitan así sus
// datos de ubicación). Los PDF no se tocan. El servidor vuelve a validar y a
// recodificar todo: esto solo evita envíos imposibles.

export const MAX_FILES = 3
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024
export const MAX_SIDE = 2560
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const ACCEPTED = new Set([...IMAGE_TYPES, 'application/pdf'])

// Pasos de reducción: lado mayor y calidad JPEG, hasta caber en el presupuesto.
const STEPS = [[MAX_SIDE, 0.85], [2048, 0.8], [1600, 0.75], [1280, 0.7], [1024, 0.65]]

async function encode(bitmap, side, quality) {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  // JPEG no tiene transparencia: fondo blanco para los PNG recortados.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
}

async function shrinkImage(file, budget) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file
  }
  if (Math.max(bitmap.width, bitmap.height) <= MAX_SIDE && file.size <= budget) {
    bitmap.close?.()
    return file
  }
  let best = null
  for (const [side, quality] of STEPS) {
    const blob = await encode(bitmap, side, quality)
    if (blob && (!best || blob.size < best.size)) best = blob
    if (blob && blob.size <= budget) break
  }
  bitmap.close?.()
  if (!best || best.size >= file.size) return file
  const name = `${file.name.replace(/\.[^.]+$/, '') || 'foto'}.jpg`
  return new File([best], name, { type: 'image/jpeg', lastModified: Date.now() })
}

// files: FileList o Array. Devuelve { files } o { error }.
export async function prepareAttachments(files) {
  const list = [...(files || [])].filter((file) => file && file.size > 0)
  if (list.length > MAX_FILES) return { error: `Selecciona como máximo ${MAX_FILES} archivos.` }
  if (list.some((file) => !ACCEPTED.has(file.type))) return { error: 'Solo se admiten fotos JPG, PNG o WebP y documentos PDF.' }
  // Lo que dejan libre los PDF se reparte entre las fotos (con margen para
  // el resto del formulario).
  const images = list.filter((file) => IMAGE_TYPES.has(file.type))
  const documentsBytes = list.filter((file) => !IMAGE_TYPES.has(file.type)).reduce((sum, file) => sum + file.size, 0)
  const budget = images.length ? Math.min(1.5 * 1024 * 1024, (MAX_TOTAL_BYTES - 96 * 1024 - documentsBytes) / images.length) : 0
  const prepared = []
  for (const file of list) prepared.push(IMAGE_TYPES.has(file.type) ? await shrinkImage(file, Math.max(budget, 200 * 1024)) : file)
  const total = prepared.reduce((sum, file) => sum + file.size, 0)
  if (total > MAX_TOTAL_BYTES) {
    return { error: 'Los archivos ocupan demasiado (máximo 4 MB en total). Envía menos fotos o un PDF más ligero.' }
  }
  return { files: prepared }
}
