'use client'

import Image from 'next/image'

// Piezas comunes de las hojas de foto de la web y el Panel: igualás
// (CrewEventPhotoSheet) y salidas y túnicas (FrontPhotoSheet). Sin acciones de
// servidor, para que cada hoja cargue solo lo suyo.

export const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
export const MAX_BYTES = 10 * 1024 * 1024
const MAX_EDGE = 2560
const KEEP_BELOW_BYTES = 3 * 1024 * 1024
export const SOURCE_LABELS = { event: 'Foto propia', step: 'Foto del Paso', titular: 'Foto del titular' }

function optimizable(src = '') {
  // Los SVG (escudos) no pasan por el optimizador de imágenes.
  if (/\.svg(?:[?#]|$)/i.test(src)) return false
  return src.startsWith('/') || /\.supabase\.co\/storage\/v1\/object\/public\//.test(src) || src.startsWith('https://upload.wikimedia.org/wikipedia/commons/')
}

export function Thumb({ src, alt = '', width, height, className, style }) {
  if (!src) return null
  if (src.startsWith('blob:') || !optimizable(src)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt} className={className} style={style} loading="lazy" decoding="async" />
  }
  return <Image src={src} alt={alt} width={width} height={height} className={className} style={style} sizes={`${width}px`} />
}

export function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="m13.5 6.5 4 4" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new window.Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    image.src = src
  })
}

// Medidas de una imagen que se sube tal cual (escudos: PNG, WEBP o SVG con
// transparencia, #escudos-front). Un SVG puede no tener medidas: se devuelven
// vacías y no pasa nada.
export async function readImageSize(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    return { width: image.naturalWidth || null, height: image.naturalHeight || null }
  } catch {
    return { width: null, height: null }
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Las fotos del móvil pesan mucho: se reducen a 2560 px de lado mayor antes de
// subir (más rápido y sin datos de ubicación). Si algo falla, va la original.
export async function prepareFile(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    const width = image.naturalWidth
    const height = image.naturalHeight
    const longest = Math.max(width, height)
    const resizable = file.type === 'image/jpeg' || file.type === 'image/webp'
    if (!resizable || (longest <= MAX_EDGE && file.size <= KEEP_BELOW_BYTES)) return { file, width, height }
    const scale = Math.min(1, MAX_EDGE / longest)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
    if (!blob || blob.size >= file.size) return { file, width, height }
    const name = file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg'
    return { file: new File([blob], name, { type: 'image/jpeg' }), width: canvas.width, height: canvas.height }
  } catch {
    return { file, width: null, height: null }
  } finally {
    URL.revokeObjectURL(url)
  }
}

