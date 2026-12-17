// Extraordinarias de Andalucía: reglas puras del calendario regional.
// Sevilla sigue siendo el núcleo documental; el resto de provincias andaluzas
// entra en /extraordinarias sin exigir ficha de Hermandad, imagen, paso o banda.
// Módulo sin dependencias del servidor ni del navegador (se prueba con node --test).

// Orden de los filtros: Sevilla primero, después el orden alfabético habitual.
export const ANDALUSIAN_PROVINCES = [
  { key: 'sevilla', name: 'Sevilla' },
  { key: 'cadiz', name: 'Cádiz' },
  { key: 'cordoba', name: 'Córdoba' },
  { key: 'granada', name: 'Granada' },
  { key: 'huelva', name: 'Huelva' },
  { key: 'jaen', name: 'Jaén' },
  { key: 'malaga', name: 'Málaga' },
  { key: 'almeria', name: 'Almería' },
]

export const ANDALUSIAN_PROVINCE_NAMES = ANDALUSIAN_PROVINCES.map((province) => province.name)

export function foldText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .trim()
}

export function provinceKey(name = '') {
  const folded = foldText(name)
  return ANDALUSIAN_PROVINCES.find((province) => province.key === folded)?.key || ''
}

export function provinceName(key = '') {
  return ANDALUSIAN_PROVINCES.find((province) => province.key === key)?.name || ''
}

// Ámbito territorial de una salida: capital, provincia de Sevilla o resto de Andalucía.
export function territorialScope({ municipality = '', province = '' } = {}) {
  const key = provinceKey(province) || 'sevilla'
  if (key !== 'sevilla') return 'andalucia'
  return foldText(municipality) === 'sevilla' ? 'capital' : 'province'
}

// Tipos de acontecimiento para el filtro (pocas opciones, legibles en móvil).
export const EXTRAORDINARY_KINDS = [
  { key: 'coronacion', label: 'Coronaciones' },
  { key: 'procesion', label: 'Procesiones' },
  { key: 'traslado', label: 'Traslados' },
  { key: 'rosario', label: 'Rosarios' },
  { key: 'via-crucis', label: 'Vía Crucis' },
  { key: 'otra', label: 'Otras salidas' },
]

export function extraordinaryKind({ outingType = '', title = '', reason = '' } = {}) {
  const type = foldText(outingType)
  const text = foldText([title, reason].join(' '))
  if (text.includes('coronacion') || type.includes('coronacion')) return 'coronacion'
  if (type.includes('traslado')) return 'traslado'
  if (type.includes('rosario')) return 'rosario'
  if (type.includes('via crucis') || type.includes('via lucis')) return 'via-crucis'
  if (type.includes('procesion')) return 'procesion'
  return 'otra'
}

export function extraordinaryKindLabel(key = '') {
  return EXTRAORDINARY_KINDS.find((kind) => kind.key === key)?.label || ''
}

// Precisión de la fecha (columna outings.date_precision; por defecto «day»).
export function normalizeDatePrecision(value) {
  return value === 'month' || value === 'year' ? value : 'day'
}

function lastDayOfMonth(date = '') {
  const [year, month] = String(date).split('-').map(Number)
  if (!year || !month) return ''
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Para el estado temporal, una cita anunciada solo por mes sigue siendo
// «próxima» hasta que acaba ese mes (o el año, si solo se conoce el año).
export function temporalWindow({ date = '', returnDate = '', datePrecision = 'day' } = {}) {
  const precision = normalizeDatePrecision(datePrecision)
  if (!date || precision === 'day') return { date, returnDate }
  if (precision === 'month') return { date, returnDate: lastDayOfMonth(date) }
  return { date, returnDate: `${String(date).slice(0, 4)}-12-31` }
}

export function normalizeConfirmation(value) {
  return value === 'pending' ? 'pending' : value === 'confirmed' ? 'confirmed' : ''
}

// Imágenes protagonistas: primero las vinculadas (con ficha publicada), y si no
// hay ninguna, el nombre en texto (outings.image_text). Nunca se inventan.
export function outingImages({ linked = [], imageText = '' } = {}) {
  const seen = new Set()
  const images = []
  for (const image of linked) {
    const name = String(image?.name || '').trim()
    const key = foldText(name)
    if (!name || seen.has(key)) continue
    seen.add(key)
    // El id (si llega) sirve para buscar la foto de la imagen en el calendario.
    images.push(image.id ? { id: image.id, name, href: image.href || '' } : { name, href: image.href || '' })
  }
  if (images.length) return images
  return String(imageText || '')
    .split(/\s*[;\n]\s*/)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ name, href: '' }))
}

// Filtros del calendario (estado de la URL ?provincia=&anio=&tipo=).
// Las vistas filtradas no se indexan: la canonical es siempre /extraordinarias.
export function readCalendarFilters(search = '') {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''))
  const province = params.get('provincia') || ''
  const year = params.get('anio') || ''
  const kind = params.get('tipo') || ''
  const view = params.get('vista') === 'archivo' ? 'archive' : 'upcoming'
  return {
    province: provinceKey(province) || 'andalucia',
    year: /^\d{4}$/.test(year) ? year : 'all',
    kind: EXTRAORDINARY_KINDS.some((item) => item.key === kind) ? kind : 'all',
    view,
  }
}

export function calendarFiltersSearch({ province = 'andalucia', year = 'all', kind = 'all', view = 'upcoming' } = {}) {
  const params = new URLSearchParams()
  if (view === 'archive') params.set('vista', 'archivo')
  if (province && province !== 'andalucia') params.set('provincia', province)
  if (year && year !== 'all') params.set('anio', year)
  if (kind && kind !== 'all') params.set('tipo', kind)
  const value = params.toString()
  return value ? `?${value}` : ''
}

export function matchesCalendarFilters(item = {}, { province = 'andalucia', year = 'all', kind = 'all', sevillaScope = 'all' } = {}) {
  if (province !== 'andalucia' && item.provinceKey !== province) return false
  if (province === 'sevilla' && sevillaScope !== 'all' && item.scope !== sevillaScope) return false
  if (year !== 'all' && String(item.year || '') !== String(year)) return false
  if (kind !== 'all' && item.kind !== kind) return false
  return true
}

// Año de referencia del calendario: desde diciembre, la temporada siguiente.
export function extraordinaryCalendarYear(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date)
  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)
  return month >= 12 ? year + 1 : year
}
