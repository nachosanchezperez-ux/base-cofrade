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
