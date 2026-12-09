// Foto de la Cruz de Guía en el orden del cortejo (HC-CRUZ-GUIA-01).
//
// Dónde vive la foto, sin tablas nuevas ni fichas vacías:
//   1. Si la Hermandad tiene una pieza patrimonial publicada que es su Cruz de
//      Guía (heritage_assets con parent_entity_id = Hermandad), la foto es la
//      portada de esa pieza en entity_media. La misma imagen sale entonces en
//      el cortejo y en la pieza de «Patrimonio».
//   2. Si no la tiene, la foto se vincula a la propia Hermandad con
//      relation_type = 'cross_guide' y is_cover = false: nunca compite con la
//      portada de la Hermandad (que usa 'hero' o is_cover).
// Al sustituir la foto, la anterior no se borra: en la pieza pasa a su galería
// (como el resto de portadas) y en la Hermandad cambia a 'cross_guide_previous'.
// Todo queda en audit_log.
//
// Este módulo es puro (sin Supabase) para poder probarlo y usarlo igual en la
// web pública y en las acciones del Panel.

export const CROSS_GUIDE_RELATION = 'cross_guide'
export const CROSS_GUIDE_PREVIOUS_RELATION = 'cross_guide_previous'
export const CROSS_GUIDE_RELATIONS = Object.freeze([CROSS_GUIDE_RELATION, CROSS_GUIDE_PREVIOUS_RELATION])

// Relaciones de una pieza que no se usan como su foto (mismo criterio que la
// subida de igualás: la portada de Hermandad y los logotipos tienen su uso).
const RESERVED_PIECE_RELATIONS = new Set(['hero', 'logo'])

function normalized(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

// «Cruz de Guía», «Cruz de guía de San Gonzalo», «Cruz de guía · Siete Palabras»
// o una pieza tipificada como «Cruz de Guía». No: «Faroles de la Cruz de Guía»,
// «Cruz parroquial», «Cruz de carey…».
export function isCrossGuidePiece({ name = '', type = '' } = {}) {
  return /^cruz de guia\b/.test(normalized(type)) || /^cruz de guia\b/.test(normalized(name))
}

// Una sola pieza, sin adivinar: la vigente; si hay varias vigentes, la que el
// tipo identifica como Cruz de Guía; si aún hay empate, ninguna (la foto irá a
// la Hermandad y no a una pieza equivocada).
export function chooseCrossGuidePiece(rows = []) {
  const candidates = rows.filter((row) => row?.id && isCrossGuidePiece(row))
  if (candidates.length <= 1) return candidates[0] || null
  const current = candidates.filter((row) => row.isCurrent !== false)
  const pool = current.length ? current : candidates
  if (pool.length === 1) return pool[0]
  const typed = pool.filter((row) => /^cruz de guia\b/.test(normalized(row.type)))
  return typed.length === 1 ? typed[0] : null
}

function bySortOrder(first, second) {
  return (first.sort_order ?? 0) - (second.sort_order ?? 0)
}

// Foto de la pieza: la misma que enseña «Patrimonio» (portada; si no, la
// relación «cover»; si no, la primera).
export function pickPieceLink(links = []) {
  const usable = links.filter((link) => !RESERVED_PIECE_RELATIONS.has(link.relation_type)).sort(bySortOrder)
  return usable.find((link) => link.is_cover)
    || usable.find((link) => link.relation_type === 'cover')
    || usable[0]
    || null
}

export function pickBrotherhoodLink(links = []) {
  return links.filter((link) => link.relation_type === CROSS_GUIDE_RELATION).sort(bySortOrder)[0] || null
}

export function normalizeCrossGuideCredit(input = '') {
  return String(input || '')
    .trim()
    .replace(/^fotograf(?:í|i)a\s*(?:[·•:|/–—-]\s*)?/i, '')
    .replace(/^foto\s*(?:[·•:|/–—-]\s*)/i, '')
    .trim()
    .slice(0, 200)
}

export function crossGuideStorageRoot(brotherhoodId) {
  return `cruz-de-guia/${brotherhoodId}`
}

export function defaultCrossGuideAlt(brotherhoodName = '') {
  const name = String(brotherhoodName || '').trim()
  return name ? `Cruz de Guía · ${name}` : 'Cruz de Guía'
}

// La tarjeta de la Cruz de Guía abre el cortejo de toda cofradía de penitencia
// con pasos (aunque aún no tenga foto ni banda); en el resto, solo si hay algo
// documentado que mostrar.
export function showsCrossGuideStop({ isPenitencia = false, hasSteps = false, hasMusic = false, hasPhoto = false } = {}) {
  if (isPenitencia && hasSteps) return true
  return hasMusic || hasPhoto
}

// ---------------------------------------------------------------------------
// HC-CRUZ-GUIA-02 · Datos de la pieza junto a la foto del cortejo.
// La tarjeta lee la misma pieza que «Patrimonio» (h.patrimonio, con sus
// heritage_interventions) y las restauraciones de heritage_updates: nada se
// duplica. Estas funciones preparan lo que se pinta y lo que se edita.

const ROLE_LABELS = {
  author: 'Autor',
  design: 'Diseño',
  design_execution: 'Diseño y ejecución',
  restoration: 'Restauración',
}

// Roles que se pueden añadir desde la web, con lo que se guarda en
// heritage_interventions (mismos valores que ya usa el Panel).
export const CROSS_GUIDE_ROLES = Object.freeze([
  { value: 'author', label: 'Autor (ejecución)', interventionType: 'Ejecución', discipline: 'Ejecución' },
  { value: 'design', label: 'Diseño', interventionType: 'Diseño', discipline: 'Diseño' },
  { value: 'design_execution', label: 'Diseño y ejecución', interventionType: 'Diseño y ejecución', discipline: 'Diseño y ejecución' },
  { value: 'restoration', label: 'Restauración', interventionType: 'Restauración', discipline: 'Restauración' },
])

export function crossGuideRoleOption(value) {
  return CROSS_GUIDE_ROLES.find((role) => role.value === value) || null
}

// Clasifica una autoría con los valores reales de la base («Ejecución»,
// «Autoría original», «execution», «Diseño», «design_and_execution»,
// «Restauración integral»…).
export function crossGuideRoleOf({ intervencion = '', rol = '', disciplina = '' } = {}) {
  const text = normalized([intervencion, rol, disciplina].filter(Boolean).join(' '))
  if (/restaur|conservaci|limpieza|intervenci(o|ó)n\b/.test(text)) return 'restoration'
  const design = /dise(n|ñ)o|design|proyecto/.test(text)
  const execution = /ejecuci|execution|autoria|creaci|realizaci|orfebr|talla|bordado/.test(text)
  if (design && execution) return 'design_execution'
  if (design) return 'design'
  return 'author'
}

// Lo que pinta la tarjeta. Solo datos documentados; vacío → null.
export function crossGuideCardData(piece, updates = []) {
  if (!piece) return null
  const people = (piece.agentes || []).filter((agent) => agent?.nombre)
  const authors = []
  const restorations = []
  for (const agent of people) {
    const role = crossGuideRoleOf(agent)
    if (role === 'restoration') {
      restorations.push({ key: `i-${agent.id}-${agent.fecha || ''}`, year: agent.fecha || '', who: agent.nombre, text: '' })
      continue
    }
    const existing = authors.find((item) => item.name === agent.nombre)
    if (existing) {
      if (existing.role !== role) existing.role = existing.role === 'design' || role === 'design' ? 'design_execution' : existing.role
      continue
    }
    authors.push({ id: agent.id, name: agent.nombre, role })
  }
  for (const update of updates || []) {
    if (!update || update.objetivoId !== piece.id || update.tipo !== 'Restauración') continue
    restorations.push({
      key: `u-${update.id}`,
      year: update.ano || update.fecha || '',
      who: (update.agentes || []).map((agent) => agent.nombre).filter(Boolean).join(', '),
      text: update.descripcion || update.titulo || '',
    })
  }
  restorations.sort((first, second) => String(first.year).localeCompare(String(second.year)))
  const data = {
    id: piece.id,
    name: piece.nombre || '',
    date: piece.fecha || '',
    authors: authors.map((item) => ({ ...item, label: ROLE_LABELS[item.role] || 'Autor' })),
    materials: piece.materiales || '',
    technique: piece.tecnica || '',
    dimensions: piece.dimensiones || '',
    description: piece.descripcion || '',
    restorations,
  }
  const hasAny = data.date || data.authors.length || data.materials || data.technique || data.dimensions || data.description || data.restorations.length
  return hasAny ? data : { ...data, empty: true }
}

// Campos de la pieza editables desde la web: nombre en el formulario → columna.
export const CROSS_GUIDE_PIECE_FIELDS = Object.freeze({
  date_from_text: { label: 'Datación', max: 120 },
  materials: { label: 'Materiales', max: 300 },
  technique: { label: 'Técnica', max: 300 },
  dimensions_text: { label: 'Medidas', max: 200 },
  description: { label: 'Descripción', max: 4000 },
})

export function normalizeCrossGuideFields(input = {}) {
  const fields = {}
  for (const [name, { max }] of Object.entries(CROSS_GUIDE_PIECE_FIELDS)) {
    const raw = String(input?.[name] ?? '').replace(/\r\n/g, '\n')
    fields[name] = (name === 'description' ? raw.trim() : raw.replace(/\s+/g, ' ').trim()).slice(0, max)
  }
  return fields
}

// Solo lo que cambia (vacío → null en la base).
export function crossGuideFieldChanges(original = {}, next = {}) {
  const before = normalizeCrossGuideFields(original)
  const after = normalizeCrossGuideFields(next)
  const changes = {}
  for (const name of Object.keys(CROSS_GUIDE_PIECE_FIELDS)) {
    if (before[name] !== after[name]) changes[name] = after[name] || null
  }
  return changes
}

// Una pieza nueva solo se crea con algún dato real: nunca vacía.
export function hasCrossGuidePieceData(fields = {}, additions = []) {
  const normalizedFields = normalizeCrossGuideFields(fields)
  return Object.values(normalizedFields).some(Boolean) || additions.length > 0
}

export function crossGuidePieceSlug(brotherhoodSlug = '', taken = []) {
  const base = `cruz-de-guia-${String(brotherhoodSlug || '').replace(/^hermandad-(de-la-|del-|de-los-|de-las-|de-)?/, '')}`
    .replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/-$/, '')
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let index = 2; index < 100; index += 1) {
    if (!used.has(`${base}-${index}`)) return `${base}-${index}`
  }
  return `${base}-${Date.now()}`
}

export function crossGuidePieceName(brotherhoodName = '') {
  const name = String(brotherhoodName || '').trim()
  return name ? `Cruz de Guía de ${name}` : 'Cruz de Guía'
}
