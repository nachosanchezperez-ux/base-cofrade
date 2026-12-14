// Contraste de la cabecera de Hermandad sin fotografía.
//
// Sin foto, el fondo de la cabecera mezcla el color principal de la Hermandad con
// negro: 78 % de color a la izquierda y 58 % a la derecha
// (BrotherhoodProgramHeroCorporate.module.css, .noPhotoVeil). Con colores claros
// (celestes, dorados, crema o blanco) las etiquetas en gris claro (#d5d7d9) y el
// texto blanco quedaban por debajo del 4,5:1 de WCAG AA: Prendimiento de Dos
// Hermanas (#D9C6A7) daba 1,9:1, y las celestes (#66B8D4), 2,5:1 (14/12/2026).
//
// Aquí se baja la proporción de color solo lo necesario para llegar a 4,5:1 con
// la etiqueta más clara. Las paletas oscuras, que son la mayoría, devuelven
// exactamente 78 % y 58 %: su cabecera no cambia.

export const HERO_PRIMARY_SHARE = 78
export const HERO_PRIMARY_SHARE_END = 58
export const HERO_MIN_CONTRAST = 4.5
const HERO_LABEL_RGB = [0xd5, 0xd7, 0xd9]
const MIN_SHARE = 20
const END_GAP = HERO_PRIMARY_SHARE - HERO_PRIMARY_SHARE_END

function parseHex(hex = '') {
  const match = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i)
  if (!match) return null
  const value = parseInt(match[1], 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function channel(value) {
  const ratio = value / 255
  return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4
}

function luminance([red, green, blue]) {
  return (0.2126 * channel(red)) + (0.7152 * channel(green)) + (0.0722 * channel(blue))
}

export function contrastRatio(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

// color-mix(in srgb, color S%, #000): cada canal se escala por S/100.
export function mixWithBlack(rgb, share) {
  return rgb.map((value) => Math.round(value * (share / 100)))
}

/**
 * Proporción de color principal para el degradado de la cabecera sin foto.
 * @returns {{ start: number, end: number }} porcentajes enteros
 */
export function heroPrimaryShares(hex = '') {
  const rgb = parseHex(hex)
  if (!rgb) return { start: HERO_PRIMARY_SHARE, end: HERO_PRIMARY_SHARE_END }
  let start = HERO_PRIMARY_SHARE
  while (start > MIN_SHARE && contrastRatio(HERO_LABEL_RGB, mixWithBlack(rgb, start)) < HERO_MIN_CONTRAST) {
    start -= 2
  }
  return { start, end: Math.max(10, Math.min(HERO_PRIMARY_SHARE_END, start - END_GAP)) }
}

/** Variables CSS para el estilo de la página de Hermandad. */
export function heroContrastStyle(hex = '') {
  const { start, end } = heroPrimaryShares(hex)
  return {
    '--hero-primary-share': `${start}%`,
    '--hero-primary-share-end': `${end}%`,
  }
}
