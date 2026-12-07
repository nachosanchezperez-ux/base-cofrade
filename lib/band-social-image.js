import { ImageResponse } from 'next/og'
import { absoluteUrl } from '@/lib/seo'
import { loadFonts } from '@/lib/section-social-image'
import { resolveSocialImageSource } from '@/lib/social-image-media'
import { getBandBySlug } from '@/lib/supabase/bands'
import { getPublishedBandColors } from '@/lib/supabase/bandColors'

// Tarjeta para compartir la ficha de una banda (vista aplicación, 07/12/2026):
// con su foto si la tiene; si no, sus colores y su escudo. Mismo esquema que la
// de las Hermandades (lib/brotherhood-social-image.js). Sin fechas: WhatsApp
// guarda la vista previa días.
const FALLBACK_PRIMARY = '#112339'
const FALLBACK_SECONDARY = '#29272C'

function safeColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback
}

function absolute(path) {
  if (!path) return ''
  return /^https?:\/\//i.test(path) ? path : absoluteUrl(path)
}

export function bandSocialLines(band = null) {
  return {
    title: band?.popularName || 'Bandas · Hilo Cofrade',
    kicker: band?.type || 'Música cofrade',
    // «1897» → «Fundación 1897»; un texto propio («Reorganizada en 1897») va tal cual.
    meta: [band?.municipality, band?.foundation ? (/^\d/.test(String(band.foundation)) ? `Fundación ${band.foundation}` : String(band.foundation)) : ''].filter(Boolean).join(' · ') || 'Sevilla y provincia',
  }
}

// Colores publicados de la banda (los mismos de su ficha); sin ellos, el azul de
// Hilo. No se usa el color por defecto de la tabla de bandas, que no es suyo.
const ROLE_ORDER = { primary: 0, identity: 1, secondary: 2, accent: 3 }
export function bandSocialColors(rows = []) {
  const valid = (Array.isArray(rows) ? rows : [])
    .map((row) => ({ hex: String(row?.hexValue || row?.hex_value || ''), role: row?.role || row?.color_role, order: Number(row?.sortOrder ?? row?.sort_order) || 0 }))
    .filter((row) => /^#?[0-9a-f]{6}$/i.test(row.hex))
    .sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.order - b.order)
    .map((row) => (row.hex.startsWith('#') ? row.hex : `#${row.hex}`))
  return { primary: valid[0] || FALLBACK_PRIMARY, secondary: valid[1] || FALLBACK_SECONDARY }
}

export async function renderBandSocialImage(slug) {
  const band = await getBandBySlug(slug).catch(() => null)
  const colors = bandSocialColors(band?.id ? await getPublishedBandColors(band.id).catch(() => []) : [])
  const primary = safeColor(colors.primary, FALLBACK_PRIMARY)
  const secondary = safeColor(colors.secondary, FALLBACK_SECONDARY)
  const [photoSrc, logoSrc, fonts] = await Promise.all([
    resolveSocialImageSource(absolute(band?.heroImagePath)),
    resolveSocialImageSource(absolute(band?.logoPath)),
    loadFonts(),
  ])
  const { title, kicker, meta } = bandSocialLines(band)

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', overflow: 'hidden', color: '#FFFFFF', background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`, fontFamily: 'Open Sans' }}>
        {photoSrc ? (
          <img src={photoSrc} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : null}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', background: photoSrc ? 'linear-gradient(90deg, rgba(6,18,31,.92) 0%, rgba(6,18,31,.72) 52%, rgba(6,18,31,.28) 100%)' : 'linear-gradient(135deg, rgba(17,35,57,.15) 0%, rgba(0,0,0,.25) 100%)' }} />
        {!photoSrc && logoSrc ? (
          <div style={{ position: 'absolute', right: 72, top: 140, width: 300, height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 36, background: band?.logoBackgroundColor || 'rgba(255,255,255,.96)' }}>
            <img src={logoSrc} alt="" style={{ width: 250, height: 250, objectFit: 'contain' }} />
          </div>
        ) : null}
        <div style={{ position: 'absolute', left: 64, top: 48, display: 'flex', alignItems: 'center', gap: 14, fontSize: 22, fontWeight: 800, letterSpacing: 3 }}>
          <div style={{ width: 34, height: 4, display: 'flex', borderRadius: 999, background: '#B01B32' }} />
          HILO COFRADE
        </div>
        <div style={{ position: 'absolute', left: 64, right: !photoSrc && logoSrc ? 420 : 64, bottom: 60, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', marginBottom: 18, padding: '8px 14px', border: '1px solid rgba(255,255,255,.42)', borderRadius: 999, background: 'rgba(7,20,34,.42)', fontSize: 20, fontWeight: 600, letterSpacing: 1.2 }}>
            {kicker}
          </div>
          <div style={{ display: 'flex', fontSize: title.length > 34 ? 54 : 66, lineHeight: 1.04, fontWeight: 800, letterSpacing: -1.6 }}>
            {title}
          </div>
          <div style={{ display: 'flex', marginTop: 22, fontSize: 24, fontWeight: 600, opacity: 0.94 }}>
            {meta}
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts }
  )
}
