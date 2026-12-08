import { Buffer } from 'node:buffer'
import { ImageResponse } from 'next/og'
import { absoluteUrl } from '@/lib/seo'
import { loadFonts } from '@/lib/section-social-image'
import { resolveSocialImageSource } from '@/lib/social-image-media'
import { getAgendaCofrade } from '@/lib/supabase/agenda-cofrade'
import { buildEsperanzaRoute, esperanzaHeroSummary } from '@/lib/esperanza-route'

// Tarjeta para compartir el especial de la Esperanza (HC-ESPERANZA-02).
//
// Verde Esperanza y oro, con las mismas fotos de la cabecera (las de las
// fichas, sin copias nuevas). Siguiendo la decisión editorial de las tarjetas
// (20/10/2026), no lleva cifras ni «hoy»: WhatsApp guarda la vista previa
// durante días. Solo el año y el tramo del 14 al 21, que no caducan.
//
// Se entrega en JPEG: con fotos, el PNG de 1200×630 pasa con facilidad de
// 1 MB y WhatsApp deja de mostrar la vista previa con imágenes tan pesadas.

export const ESPERANZA_SOCIAL_IMAGE_SIZE = { width: 1200, height: 630 }
export const ESPERANZA_SOCIAL_IMAGE_ALT = 'Besamanos de la Esperanza en Sevilla y provincia · Hilo Cofrade'

const GREEN_DARK = '#0F2A21'
const GREEN = '#1F5A41'
const GOLD = '#EFD5A0'
const BRAND_RED = '#B01B32'
const PHOTO_WIDTH = 470
const GAP = 6

function PhotoMosaic({ photos }) {
  const [first, ...rest] = photos
  const cell = (photo, style) => (
    <img
      key={photo.src}
      src={photo.data}
      alt=""
      style={{ objectFit: 'cover', objectPosition: '50% 28%', ...style }}
    />
  )
  const height = ESPERANZA_SOCIAL_IMAGE_SIZE.height
  if (!rest.length) {
    return <div style={{ display: 'flex', width: PHOTO_WIDTH, height }}>{cell(first, { width: PHOTO_WIDTH, height })}</div>
  }
  const half = (PHOTO_WIDTH - GAP) / 2
  const stacked = rest.length > 1
  return (
    <div style={{ display: 'flex', width: PHOTO_WIDTH, height, gap: GAP, background: GOLD }}>
      {cell(first, { width: half, height })}
      <div style={{ display: 'flex', flexDirection: 'column', width: half, height, gap: GAP }}>
        {stacked
          ? rest.slice(0, 2).map((photo) => cell(photo, { width: half, height: (height - GAP) / 2 }))
          : cell(rest[0], { width: half, height })}
      </div>
    </div>
  )
}

async function loadPhotos(summary) {
  const sources = await Promise.all((summary?.photos || []).map(async (photo) => ({
    ...photo,
    data: await resolveSocialImageSource(photo.src.startsWith('/') ? absoluteUrl(photo.src) : photo.src).catch(() => ''),
  })))
  return sources.filter((photo) => photo.data)
}

export async function renderEsperanzaSocialImage() {
  const [agenda, fonts] = await Promise.all([
    getAgendaCofrade().catch(() => null),
    loadFonts().catch(() => undefined),
  ])
  const route = agenda ? buildEsperanzaRoute(agenda.items, agenda.today) : null
  const summary = esperanzaHeroSummary(route)
  const year = route?.window?.year || ''
  const photos = await loadPhotos(summary)

  const image = new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: `linear-gradient(140deg, ${GREEN_DARK} 0%, ${GREEN} 100%)`,
          color: '#FFFFFF',
          fontFamily: fonts ? 'Open Sans' : 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, position: 'relative', padding: '70px 64px 0 72px' }}>
          <div style={{ display: 'flex', color: GOLD, fontSize: 25, fontWeight: 800, letterSpacing: 2.4, textTransform: 'uppercase' }}>
            {`Sevilla y provincia${year ? ` · ${year}` : ''}`}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 26, fontSize: photos.length ? 78 : 92, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2.4 }}>
            <div style={{ display: 'flex' }}>Besamanos de</div>
            <div style={{ display: 'flex' }}>la Esperanza</div>
          </div>
          <div style={{ display: 'flex', marginTop: 26, color: GOLD, fontSize: 34, fontWeight: 600 }}>
            Del 14 al 21 de diciembre
          </div>
          <div style={{ display: 'flex', marginTop: 8, color: '#E7EFE9', fontSize: 28, fontWeight: 400 }}>
            Horarios, templos y tu ruta día a día
          </div>
          <div style={{ position: 'absolute', left: 60, right: 64, bottom: 62, display: 'flex', alignItems: 'center' }}>
            <div style={{ display: 'flex', width: 24, height: 24, borderRadius: 999, background: BRAND_RED }} />
            <div style={{ display: 'flex', flexGrow: 1, height: 7, background: BRAND_RED }} />
            <div style={{ display: 'flex', width: 24, height: 24, borderRadius: 999, background: BRAND_RED }} />
            <div style={{ display: 'flex', alignItems: 'baseline', marginLeft: 34, fontSize: 36 }}>
              <span style={{ fontWeight: 800 }}>Hilo</span>
              <span style={{ fontWeight: 400, marginLeft: 10 }}>Cofrade</span>
            </div>
          </div>
        </div>
        {photos.length ? <PhotoMosaic photos={photos} /> : null}
      </div>
    ),
    { ...ESPERANZA_SOCIAL_IMAGE_SIZE, ...(fonts ? { fonts } : {}) }
  )

  const png = Buffer.from(await image.arrayBuffer())
  try {
    const { default: sharp } = await import('sharp')
    const jpeg = await sharp(png).jpeg({ quality: 82, mozjpeg: true }).toBuffer()
    return new Response(jpeg, { headers: { 'Content-Type': 'image/jpeg' } })
  } catch {
    // Sin sharp, la misma tarjeta en PNG antes que ninguna.
    return new Response(png, { headers: { 'Content-Type': 'image/png' } })
  }
}
