import { Buffer } from 'node:buffer'
import { ImageResponse } from 'next/og'
import { loadFonts } from '@/lib/section-social-image'
import { esperanzaWindow } from '@/lib/esperanza-route'
import { esperanzaEmblemSvg } from '@/lib/esperanza-emblem'
import { madridDateKey } from '@/lib/relative-day'

// Tarjeta para compartir el especial de la Esperanza (HC-ESPERANZA-02).
//
// Verde Esperanza y oro, con el emblema del ancla y la mariquilla en lugar de
// fotografías, igual que la cabecera. Siguiendo la decisión editorial de las
// tarjetas (20/10/2026), no lleva cifras ni «hoy»: WhatsApp guarda la vista
// previa durante días. Solo el año y el tramo del 14 al 21, que no caducan.
//
// Se entrega en JPEG, mucho más ligero que el PNG para WhatsApp.

export const ESPERANZA_SOCIAL_IMAGE_SIZE = { width: 1200, height: 630 }
export const ESPERANZA_SOCIAL_IMAGE_ALT = 'Besamanos de la Esperanza en Sevilla y provincia · Hilo Cofrade'

const GREEN_DARK = '#0F2A21'
const GREEN = '#1F5A41'
const GOLD = '#EFD5A0'
const BRAND_RED = '#B01B32'
const EMBLEM_WIDTH = 440
const EMBLEM_SRC = `data:image/svg+xml;base64,${Buffer.from(esperanzaEmblemSvg()).toString('base64')}`

function AnchorEmblem() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: EMBLEM_WIDTH, height: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 392,
          height: 392,
          borderRadius: 999,
          border: '2px solid rgba(239, 213, 160, 0.55)',
          background: 'radial-gradient(circle at 50% 45%, rgba(239, 213, 160, 0.2), rgba(15, 42, 33, 0.4) 70%)',
        }}
      >
        <img src={EMBLEM_SRC} alt="" width={240} height={330} />
      </div>
    </div>
  )
}

export async function renderEsperanzaSocialImage() {
  const fonts = await loadFonts().catch(() => undefined)
  const year = esperanzaWindow(madridDateKey())?.year || ''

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
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, position: 'relative', padding: '70px 24px 0 72px' }}>
          <div style={{ display: 'flex', color: GOLD, fontSize: 25, fontWeight: 800, letterSpacing: 2.4, textTransform: 'uppercase' }}>
            {`Sevilla y provincia${year ? ` · ${year}` : ''}`}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 26, fontSize: 80, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2.4 }}>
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
        <AnchorEmblem />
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
