// HC-PANEL-360 · C1: medición de Colabora sin datos personales.
// Solo valores cerrados: de dónde llega (ficha o directo), en qué paso se queda.
// Nunca textos libres, nombres de fichas, archivos ni contacto. Módulo puro.

const STEP_BY_FIELD = [
  [/^(entity|band)_/, 'ficha'],
  [/^(sources|attachments|photo_|rights_)/, 'fuentes'],
  [/^contact_/, 'contacto'],
  [/^privacy_consent$/, 'consentimiento'],
  [/^contributor_profile$/, 'perfil'],
]

export function colaboraStep(fieldName = '') {
  const name = String(fieldName || '')
  if (!name || name === 'category' || name === 'website' || name === 'form_ticket') return ''
  for (const [pattern, step] of STEP_BY_FIELD) if (pattern.test(name)) return step
  return 'campos'
}

// prefill viene de lib/contributions/prefill.js: con ruta de ficha → «ficha»;
// solo con categoría (Agenda, Igualás, Música) → «acceso»; sin nada → «directo».
export function colaboraOrigin(prefill) {
  if (!prefill) return 'directo'
  if (prefill.path) {
    const section = String(prefill.path).split('/')[1] || ''
    return ['hermandades', 'bandas', 'imagenes', 'pasos', 'marchas', 'autores'].includes(section) ? `ficha_${section}` : 'ficha'
  }
  return prefill.category ? 'acceso' : 'directo'
}
