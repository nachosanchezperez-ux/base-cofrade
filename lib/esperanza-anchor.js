import { Buffer } from 'node:buffer'

// Ancla de la Esperanza (HC-ESPERANZA-02): el símbolo cristiano de la
// esperanza («la tenemos como ancla del alma», Hebreos 6, 19), dibujado a
// trazo propio para no depender de fotografías. Una sola fuente: la cabecera
// del especial, la tarjeta de la portada y la imagen para compartir usan este
// mismo dibujo. Es decorativo: quien lo use debe ocultarlo a lectores de
// pantalla (aria-hidden) o darle alt vacío.

export const ESPERANZA_GOLD = '#EFD5A0'

export function esperanzaAnchorSvg({ color = ESPERANZA_GOLD, width = 120, height = 160 } = {}) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160" width="${width}" height="${height}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">`,
    // Arganeo (la argolla).
    '<circle cx="60" cy="15" r="8.5" stroke-width="3.6"/>',
    // Cepo: la cruz del ancla, con remates en rombo.
    '<path d="M36 41 H84" stroke-width="4"/>',
    `<path d="M29 41 L34 37 L39 41 L34 45 Z" fill="${color}" stroke-width="1.5"/>`,
    `<path d="M81 41 L86 37 L91 41 L86 45 Z" fill="${color}" stroke-width="1.5"/>`,
    // Caña, más ancha al bajar.
    `<path d="M58.2 24 L61.8 24 L63 138 L57 138 Z" fill="${color}" stroke-width="1"/>`,
    // Brazos, que se abren desde la cruz del ancla.
    '<path d="M21 101 C23 126 39 141 60 141 C81 141 97 126 99 101" stroke-width="4.2"/>',
    // Uñas: dos puntas curvas que rematan los brazos.
    `<path d="M13 80 Q17 95 9 106 Q19 101 29 103 Q19 94 13 80 Z" fill="${color}" stroke-width="1.5"/>`,
    `<path d="M107 80 Q103 95 111 106 Q101 101 91 103 Q101 94 107 80 Z" fill="${color}" stroke-width="1.5"/>`,
    // Diamante (la unión de caña y brazos).
    `<path d="M60 134 L65 141 L60 148 L55 141 Z" fill="${color}" stroke-width="1.5"/>`,
    '</svg>',
  ].join('')
}

export function esperanzaAnchorDataUri(options) {
  return `data:image/svg+xml;base64,${Buffer.from(esperanzaAnchorSvg(options)).toString('base64')}`
}
