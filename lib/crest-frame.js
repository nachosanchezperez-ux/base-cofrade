// Cálculo puro del encuadre de un escudo por su silueta (ver FramedCrest).

// Recuadro del dibujo en fracciones (0–1) de la imagen, o null.
export function inkBox(data, width, height) {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      const alpha = data[i + 3]
      // Ni transparente ni blanco de fondo: es dibujo.
      if (alpha > 24 && !(data[i] > 238 && data[i + 1] > 238 && data[i + 2] > 238)) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  return { x: minX / width, y: minY / height, w: (maxX - minX + 1) / width, h: (maxY - minY + 1) / height }
}

// Posición y tamaño de la imagen para que su dibujo llene `box` centrado.
export function frameFor({ naturalWidth, naturalHeight, ink, box }) {
  const contentW = naturalWidth * ink.w
  const contentH = naturalHeight * ink.h
  const scale = box / Math.max(contentW, contentH)
  const width = naturalWidth * scale
  const height = naturalHeight * scale
  return {
    width,
    height,
    left: (box - contentW * scale) / 2 - naturalWidth * ink.x * scale,
    top: (box - contentH * scale) / 2 - naturalHeight * ink.y * scale,
  }
}
