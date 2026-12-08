import {
  ESPERANZA_SOCIAL_IMAGE_ALT,
  ESPERANZA_SOCIAL_IMAGE_SIZE,
  renderEsperanzaSocialImage,
} from '@/lib/esperanza-social-image'

// Vista previa al compartir (WhatsApp, X, Facebook): verde y oro con el ancla.
// Se rehace cada hora para que el año cambie solo; nunca lleva cifras del día.
export const revalidate = 3600
export const alt = ESPERANZA_SOCIAL_IMAGE_ALT
export const size = ESPERANZA_SOCIAL_IMAGE_SIZE
export const contentType = 'image/jpeg'

export default function Image() {
  return renderEsperanzaSocialImage()
}
