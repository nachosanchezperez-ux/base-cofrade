export function gloryDisplayTitle(title = '', year = null) {
  const source = String(title || '').trim()
  if (!source) return ''

  const withoutPrefix = source
    .replace(/^(?:Solemne\s+)?Procesión(?:\s+Triunfal)?(?:\s+de\s+Gloria)?\s+(?:del|de\s+(?:la|el|los|las)|de)\s+/i, '')
    .replace(/^(?:la|el|los|las)\s+(?=[A-ZÁÉÍÓÚÜÑ])/i, '')

  const expectedYear = Number(year)
  const withoutYear = expectedYear
    ? withoutPrefix.replace(new RegExp(`\\s+${expectedYear}$`), '')
    : withoutPrefix.replace(/\s+(?:19|20)\d{2}$/, '')

  // «… de la Macarena · 2026» deja un «·» colgando al quitar el año.
  return withoutYear.replace(/[\s·,:;–-]+$/u, '').trim() || source
}

// «Procesión de la Pura y Limpia del Postigo 2026» se muestra como «Pura y
// Limpia del Postigo», igual que la Hermandad: entonces no se repite el nombre
// y la línea de la Hermandad pasa a ser el enlace a su ficha.
const normalizeName = (value = '') => String(value || '')
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/^(?:real\s+|ilustre\s+|pontificia\s+)*(?:hermandad|cofradia|agrupacion parroquial)\s+(?:de\s+(?:la|el|los|las)\s+|del\s+|de\s+)?/, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

export function gloryRepeatsBrotherhood(displayTitle = '', brotherhoodName = '') {
  const title = normalizeName(displayTitle)
  return Boolean(title) && title === normalizeName(brotherhoodName)
}
