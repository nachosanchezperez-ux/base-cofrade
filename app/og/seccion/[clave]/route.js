import { notFound } from 'next/navigation'
import { renderSectionSocialImage } from '@/lib/section-social-image'

// Imágenes para compartir de las secciones de la barra de la aplicación
// (07/12/2026). Van en una ruta propia, y no como opengraph-image.js de la
// sección, para que no las hereden las fichas hijas que ya tienen su foto
// (extraordinarias y glorias). Fuera de /api/: robots.txt bloquea /api/ y
// las vistas previas de WhatsApp necesitan leer la imagen.
const SHAREABLE = new Set(['extraordinarias', 'bands', 'glory'])

export const revalidate = 86400

export async function GET(_request, { params }) {
  const { clave } = await params
  if (!SHAREABLE.has(clave)) notFound()
  return renderSectionSocialImage(clave)
}
