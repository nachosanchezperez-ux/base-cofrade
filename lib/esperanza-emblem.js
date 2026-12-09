// Emblema de la Esperanza (HC-ESPERANZA-02, 08/12/2026): el ancla de oro con
// la mariquilla de esmeraldas prendida en su cruz. Dibujo propio, sin fotos.
// Una sola fuente: la imagen para compartir lo usa directamente y
// public/brand/esperanza-ancla-mariquilla.svg se genera con
// `node scripts/esperanza-emblem.mjs` (un test comprueba que coinciden).
// Los identificadores llevan el prefijo «esp-» para no chocar con otros SVG.

export const ESPERANZA_EMBLEM_PATH = '/brand/esperanza-ancla-mariquilla.svg'
export const ESPERANZA_EMBLEM_SIZE = { width: 240, height: 330 }

const f = (n) => Number(n.toFixed(1))
const polar = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}

const DEFS = `<defs>
<linearGradient id="esp-oro" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0D9A6"/><stop offset=".5" stop-color="#C39555"/><stop offset="1" stop-color="#8A6233"/></linearGradient>
<linearGradient id="esp-oro-u" gradientUnits="userSpaceOnUse" x1="40" y1="20" x2="200" y2="300"><stop offset="0" stop-color="#F3DFAF"/><stop offset=".45" stop-color="#D2A866"/><stop offset=".75" stop-color="#B5874B"/><stop offset="1" stop-color="#8A6233"/></linearGradient>
<radialGradient id="esp-esm" cx=".42" cy=".36" r=".75"><stop offset="0" stop-color="#3DCB8C"/><stop offset=".45" stop-color="#14935C"/><stop offset="1" stop-color="#0A4F33"/></radialGradient>
<linearGradient id="esp-mesa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5FE0A6" stop-opacity=".9"/><stop offset="1" stop-color="#0F7A4B" stop-opacity=".6"/></linearGradient>
<radialGradient id="esp-bri" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="#E4EAEE"/><stop offset="1" stop-color="#A9B4BC"/></radialGradient>
</defs>`

function brillante(cx, cy, r) {
  const t = r * 0.5
  const out = [`<circle cx="${f(cx)}" cy="${f(cy)}" r="${r}" fill="url(#esp-bri)" stroke="#8C979F" stroke-width=".5"/>`]
  const lines = []
  for (let j = 0; j < 8; j += 1) {
    const a = (2 * Math.PI * j) / 8
    for (const d of [Math.PI / 8, -Math.PI / 8]) {
      lines.push(`M${f(cx + t * Math.cos(a))} ${f(cy + t * Math.sin(a))}L${f(cx + r * Math.cos(a + d))} ${f(cy + r * Math.sin(a + d))}`)
    }
  }
  out.push(`<path d="${lines.join('')}" stroke="#7F8C95" stroke-opacity=".45" stroke-width=".5"/>`)
  const pts = Array.from({ length: 8 }, (_, j) => `${f(cx + t * Math.cos((2 * Math.PI * j) / 8))},${f(cy + t * Math.sin((2 * Math.PI * j) / 8))}`).join(' ')
  out.push(`<polygon points="${pts}" fill="#FFFFFF" fill-opacity=".75" stroke="#8C979F" stroke-opacity=".6" stroke-width=".5"/>`)
  return out.join('')
}

function garras(cx, cy, size = 8, r = 7.2) {
  const out = [`<rect x="${f(cx - size)}" y="${f(cy - size)}" width="${2 * size}" height="${2 * size}" rx="3" fill="url(#esp-oro)" transform="rotate(45 ${f(cx)} ${f(cy)})"/>`]
  for (let j = 0; j < 4; j += 1) {
    const [x, y] = polar(cx, cy, size + 2.5, 90 * j)
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="2.4" fill="url(#esp-oro)"/>`)
  }
  out.push(brillante(cx, cy, r))
  return out.join('')
}

function esmeralda(cx, cy, rot) {
  const out = []
  const n = 34; const rx = 17.3; const ry = 22.3; const ro = (rot * Math.PI) / 180
  for (let i = 0; i < n; i += 1) {
    const t = (2 * Math.PI * i) / n
    const ex = rx * Math.cos(t); const ey = ry * Math.sin(t)
    out.push(`<circle cx="${f(cx + ex * Math.cos(ro) - ey * Math.sin(ro))}" cy="${f(cy + ex * Math.sin(ro) + ey * Math.cos(ro))}" r="1.9" fill="url(#esp-oro)"/>`)
  }
  out.push(`<g transform="rotate(${f(rot)} ${f(cx)} ${f(cy)})">`)
  out.push(`<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${rx}" ry="${ry}" fill="url(#esp-oro)"/>`)
  out.push(`<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="15.5" ry="20.5" fill="url(#esp-esm)" stroke="#0A4F33" stroke-width=".6"/>`)
  const tx = 8.5; const ty = 12
  const facet = (j) => (2 * Math.PI * j) / 8 + Math.PI / 8
  const lines = Array.from({ length: 8 }, (_, j) => `M${f(cx + tx * Math.cos(facet(j)))} ${f(cy + ty * Math.sin(facet(j)))}L${f(cx + 15.5 * Math.cos(facet(j)))} ${f(cy + 20.5 * Math.sin(facet(j)))}`).join('')
  out.push(`<path d="${lines}" stroke="#062E1E" stroke-opacity=".35" stroke-width=".7"/>`)
  const pts = Array.from({ length: 8 }, (_, j) => `${f(cx + tx * Math.cos(facet(j)))},${f(cy + ty * Math.sin(facet(j)))}`).join(' ')
  out.push(`<polygon points="${pts}" fill="url(#esp-mesa)" stroke="#0A4F33" stroke-opacity=".5" stroke-width=".6"/>`)
  out.push(`<ellipse cx="${f(cx - 4)}" cy="${f(cy - 8)}" rx="3.2" ry="1.6" fill="#FFFFFF" opacity=".55" transform="rotate(-25 ${f(cx - 4)} ${f(cy - 8)})"/>`)
  out.push('</g>')
  return out.join('')
}

function mariquilla(C = 100) {
  const spokes = Array.from({ length: 6 }, (_, k) => {
    const [x, y] = polar(C, C, 86, -90 + 60 * k)
    return `M${C} ${C}L${f(x)} ${f(y)}`
  }).join('')
  const out = [`<path d="${spokes}" stroke="url(#esp-oro-u)" stroke-width="3.2" stroke-linecap="round"/>`]
  for (let k = 0; k < 6; k += 1) {
    const a = -90 + 60 * k
    const [cx, cy] = polar(C, C, 48, a)
    out.push(esmeralda(cx, cy, a + 90))
  }
  for (let j = 0; j < 8; j += 1) {
    const [x, y] = polar(C, C, 11.5, 45 * j)
    out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="4.6" fill="url(#esp-oro)"/>`)
  }
  out.push(`<circle cx="${C}" cy="${C}" r="12.5" fill="url(#esp-oro)"/>`, brillante(C, C, 10.5))
  for (let k = 0; k < 6; k += 1) {
    const [cx, cy] = polar(C, C, 88, -90 + 60 * k)
    out.push(garras(cx, cy))
  }
  return out.join('')
}

export function esperanzaEmblemSvg() {
  const G = 'url(#esp-oro-u)'
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 330" width="240" height="330">',
    DEFS,
    `<circle cx="120" cy="19" r="12" fill="none" stroke="${G}" stroke-width="6.5"/>`,
    `<path d="M116.5 30L123.5 30L126 282L114 282Z" fill="${G}"/>`,
    `<path d="M44 104H196" stroke="${G}" stroke-width="8" stroke-linecap="round"/>`,
    `<path d="M40 206C44 256 76 282 120 282C164 282 196 256 200 206" fill="none" stroke="${G}" stroke-width="8.5" stroke-linecap="round"/>`,
    `<path d="M28 164Q36 194 20 216Q40 206 60 210Q40 192 28 164Z" fill="${G}"/>`,
    `<path d="M212 164Q204 194 220 216Q200 206 180 210Q200 192 212 164Z" fill="${G}"/>`,
    garras(34, 104, 9, 8),
    garras(206, 104, 9, 8),
    garras(120, 284, 10, 9),
    `<g transform="translate(120 104) scale(.6) translate(-100 -100)">${mariquilla()}</g>`,
    '</svg>',
  ].join('')
}
