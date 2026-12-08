import { renderBandSocialImage } from '@/lib/band-social-image'

export const alt = 'Hilo Cofrade · ficha de banda'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function OpenGraphImage({ params }) {
  const { slug } = await params
  return renderBandSocialImage(slug)
}
