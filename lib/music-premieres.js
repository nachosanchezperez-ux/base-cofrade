import { presentBandPremiere } from './bands/premieres.js'

export const ANDALUSIAN_PROVINCES = ['Almería', 'Cádiz', 'Córdoba', 'Granada', 'Huelva', 'Jaén', 'Málaga', 'Sevilla']
export const PREMIERE_PATH = '/estrenos-musicales'
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true })
export const normalizePremiereText = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const provinceName = (value) => ANDALUSIAN_PROVINCES.find((name) => normalizePremiereText(name) === normalizePremiereText(value)) || ''
const unique = (values) => [...new Set(values.filter(Boolean))]
const mapBy = (rows, key = 'id') => new Map(rows.map((row) => [row[key], row]))
function groupBy(rows, key) {
  const groups = new Map()
  for (const row of rows) {
    const list = groups.get(row[key]) || []
    list.push(row)
    groups.set(row[key], list)
  }
  return groups
}
export function safePremiereUrl(value) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''
  } catch { return '' }
}
export function premiereMunicipalityIndex(municipalities) {
  const index = new Map()
  for (const row of municipalities) {
    const key = normalizePremiereText(row.name)
    if (!key) continue
    const list = index.get(key) || []
    list.push(row)
    index.set(key, list)
  }
  return index
}
// Event geography is independent of the band's home. A parenthesized
// municipality (e.g. Montequinto (Dos Hermanas)) is explicit evidence.
export function premiereProvince(value, index) {
  const text = String(value || '').trim()
  const candidates = [text, text.match(/\(([^()]+)\)\s*$/)?.[1]]
  for (const candidate of candidates) {
    if (!candidate) continue
    const matches = index.get(normalizePremiereText(candidate)) || []
    const provinces = unique(matches.map((row) => normalizePremiereText(row.province)))
    if (provinces.length === 1) return provinceName(provinces[0])
    if (provinces.length > 1) return ''
  }
  return ''
}
const hrefFor = (entity) => {
  const paths = { march: 'marchas', band: 'bandas', agent: 'autores', brotherhood: 'hermandades', image: 'imagenes', step: 'pasos' }
  return entity?.slug && entity.status === 'published' && paths[entity.entity_type] ? '/' + paths[entity.entity_type] + '/' + entity.slug : ''
}
const bandType = (value) => {
  const normalized = normalizePremiereText(value)
  if (['cornetas y tambores', 'banda de cornetas y tambores'].includes(normalized)) return 'Cornetas y Tambores'
  if (normalized === 'agrupacion musical') return 'Agrupación Musical'
  if (normalized === 'banda de musica') return 'Banda de Música'
  if (normalized === 'capilla musical') return 'Capilla Musical'
  return value || 'Formación musical'
}
export function buildPremiereDirectory({ premieres, entities, bands, marches, municipalities, authors, dedications, sources }) {
  const entityById = mapBy(entities.filter((item) => item.status === 'published'))
  const bandById = mapBy(bands, 'entity_id')
  const marchById = mapBy(marches, 'entity_id')
  const municipalityById = mapBy(municipalities)
  const municipalityIndex = premiereMunicipalityIndex(municipalities)
  const authorsByMarch = groupBy(authors.filter((row) => row.status === 'published'), 'march_entity_id')
  const dedicationsByMarch = groupBy(dedications.filter((row) => row.status === 'published'), 'march_entity_id')
  const sourceById = mapBy(sources)
  const items = []
  for (const row of premieres) {
    if (row.status !== 'published') continue
    const band = entityById.get(row.band_entity_id)
    const bandProfile = bandById.get(row.band_entity_id)
    if (band?.entity_type !== 'band' || !hrefFor(band) || !bandProfile) continue
    const march = entityById.get(row.march_entity_id)
    const marchProfile = marchById.get(row.march_entity_id)
    if (row.march_entity_id && (march?.entity_type !== 'march' || !hrefFor(march) || !marchProfile)) continue
    const source = sourceById.get(row.source_id)
    if (!source) continue
    const municipality = String(row.municipality_text || '').trim()
    const province = premiereProvince(municipality, municipalityIndex)
    const bandProvince = provinceName(municipalityById.get(bandProfile.municipality_id)?.province)
    // Only confirmed Andalusian event locations, plus explicitly unlocated
    // premieres by Andalusian bands (separate group; no geographic attribution).
    if (!province && (municipality || !bandProvince)) continue
    const date = /^\d{4}-\d{2}-\d{2}$/.test(row.premiere_date || '') ? row.premiere_date : ''
    const year = date ? Number(date.slice(0, 4)) : Number(row.premiere_year)
    if (!Number.isInteger(year) || year < 1800 || year > 2200) continue
    const credits = (authorsByMarch.get(row.march_entity_id) || []).flatMap((credit) => {
      const agent = entityById.get(credit.agent_entity_id)
      return agent?.entity_type === 'agent' ? [{ name: agent.name, href: hrefFor(agent), role: credit.author_role }] : []
    })
    if (!credits.length && row.composer_name) credits.push({ name: row.composer_name, href: '', role: 'composer' })
    const targets = (dedicationsByMarch.get(row.march_entity_id) || []).flatMap((dedication) => {
      const entity = entityById.get(dedication.dedicatee_entity_id)
      const name = entity?.name || dedication.dedication_text
      return name ? [{ name, href: hrefFor(entity), text: dedication.dedication_text || '' }] : []
    })
    const presentation = presentBandPremiere(row.description)
    items.push({
      id: row.id, year, date, title: row.title || march?.name, marchId: march?.id || '', marchHref: hrefFor(march),
      bandId: band.id, bandName: band.name, bandHref: hrefFor(band),
      type: bandType(bandProfile.band_type), logoPath: bandProfile.logo_path || '', logoBackground: bandProfile.logo_background_color || '',
      province, municipality, venue: row.venue_text || '', novelty: presentation.type, workType: marchProfile?.work_type || '',
      credits, composerName: row.composer_name || '', dedications: targets, description: presentation.description,
      videoUrl: safePremiereUrl(row.video_url), sourceName: source.name, sourceUrl: safePremiereUrl(source.url),
      updatedAt: row.updated_at || row.created_at || '',
    })
  }
  return items.sort((a, b) => b.year - a.year || b.date.localeCompare(a.date) || collator.compare(a.title, b.title) || a.id.localeCompare(b.id))
}

export function premiereYears(items) {
  return [...new Set(items.map((item) => item.year))].sort((a, b) => b - a)
}
export function premiereFilters(params = {}) {
  const keys = ['q', 'provincia', 'localidad', 'banda', 'autor', 'dedicatoria', 'formacion', 'tipo']
  return Object.fromEntries(keys.map((key) => [key, typeof params[key] === 'string' ? params[key].trim().slice(0, 250) : '']))
}
const facets = {
  provincia: (item) => [item.province || 'Sin provincia documentada'],
  localidad: (item) => [item.municipality],
  banda: (item) => [item.bandName],
  autor: (item) => item.credits.map((credit) => credit.name),
  dedicatoria: (item) => item.dedications.map((dedication) => dedication.name),
  formacion: (item) => [item.type],
  tipo: (item) => [item.novelty],
}
export function premiereFacetOptions(items) {
  return Object.fromEntries(Object.entries(facets).map(([key, getValues]) => [
    key, (key === 'provincia' ? [...ANDALUSIAN_PROVINCES, ...(items.some((item) => !item.province) ? ['Sin provincia documentada'] : [])] : unique(items.flatMap(getValues)).sort(collator.compare)),
  ]))
}
export function filterPremieres(items, filters) {
  const q = normalizePremiereText(filters.q)
  return items.filter((item) => {
    if (q && !normalizePremiereText([item.title, item.bandName, item.composerName, item.municipality, item.venue, item.workType, item.novelty, ...item.credits.map((credit) => credit.name), ...item.dedications.flatMap((dedication) => [dedication.name, dedication.text])].join(' ')).includes(q)) return false
    return Object.entries(facets).every(([key, values]) => !filters[key] || values(item).some((value) => normalizePremiereText(value) === normalizePremiereText(filters[key])))
  })
}
export function groupPremieres(items) {
  const groups = new Map()
  for (const item of items) {
    const month = item.date ? item.date.slice(0, 7) : 'undated'
    const list = groups.get(month) || []
    list.push(item)
    groups.set(month, list)
  }
  return [...groups].map(([key, entries]) => ({ key, items: entries }))
}
