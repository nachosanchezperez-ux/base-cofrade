// Certificador editorial incremental (HC-AUTO-CORE-01A) · modelo común.
//
// Funciones puras, sin Supabase ni Next.js: reciben filas ya leídas y devuelven
// incidencias priorizadas. Reutilizan el control de integridad (lib/integrity) y
// los criterios de Datos → Salud del Panel; no duplican sus reglas.

import { publicEntityHref } from '../../editorial-freshness.js'
import { crewEventDetailHref } from '../../crew-event-url-policy.js'

export const SITE_URL = 'https://hilocofrade.es'

// Las nueve familias del encargo, más la información práctica de la Agenda, que
// ya comprobaba el control de integridad y es la más sensible a la proximidad.
export const CATEGORIES = {
  sources: 'Entidades sin fuentes',
  relations: 'Relaciones incompletas',
  duplicates: 'Posibles duplicados',
  'step-photos': 'Pasos sin fotografía reutilizable',
  crests: 'Hermandades sin escudo',
  'crew-calls': 'Igualás sin paso o capataz',
  music: 'Acompañamientos musicales caducados o incoherentes',
  'event-contradictions': 'Contradicciones en acontecimientos',
  publication: 'Problemas de publicación pública',
  propagation: 'Propagación a las secciones públicas',
  'agenda-practical': 'Información práctica de la Agenda',
  // HC-MEDIA-AUTO-01
  'media-quality': 'Calidad de fotografías (resolución, encuadre, fondo y crédito)',
}

export const PRIORITIES = ['P0', 'P1', 'P2']

export const PRIORITY_LABELS = {
  P0: 'P0 · Crítico',
  P1: 'P1 · Alto',
  P2: 'P2 · Medio',
}

// Proximidad temporal de la cita afectada.
export const IMMINENT_DAYS = 7
export const UPCOMING_DAYS = 30

const DAY_MS = 86_400_000

export function daysBetween(fromDate, toDate) {
  if (!fromDate || !toDate) return null
  const a = Date.parse(`${String(fromDate).slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${String(toDate).slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((b - a) / DAY_MS)
}

export function proximityOf(actDate, today) {
  const days = daysBetween(today, actDate)
  if (days == null) return { days: null, label: 'sin fecha', key: 'none' }
  if (days < 0) return { days, label: `hace ${-days} día${days === -1 ? '' : 's'}`, key: 'past' }
  if (days === 0) return { days, label: 'hoy', key: 'imminent' }
  if (days <= IMMINENT_DAYS) return { days, label: days === 1 ? 'mañana' : `en ${days} días`, key: 'imminent' }
  if (days <= UPCOMING_DAYS) return { days, label: `en ${days} días`, key: 'upcoming' }
  return { days, label: `en ${days} días`, key: 'later' }
}

// Clasificación P0/P1/P2. Tres ejes, en este orden:
//   1. gravedad: error confirmado (1) · requiere criterio o falta un dato que se
//      muestra (2) · dato incompleto (3);
//   2. impacto público: lo que no está publicado baja un nivel; un enlace público
//      roto («broken») sube uno;
//   3. proximidad: una cita en los próximos 7 días sube un nivel; una ya pasada
//      baja uno.
// Resultado: ≤0 → P0, 1 → P1, ≥2 → P2. Un error confirmado y público es P1; solo
// llega a P0 si la cita es inminente o rompe una URL pública.
const GRAVITY = { error: 1, warning: 2, incomplete: 3 }

export function classifyPriority({ severity, isPublic = true, impact = '', proximity = { key: 'none' } }) {
  let level = GRAVITY[severity] ?? 3
  const why = [severity === 'error' ? 'error confirmado' : severity === 'warning' ? 'requiere revisión' : 'dato incompleto']
  if (!isPublic) { level += 1; why.push('no publicado') }
  else why.push('visible en la web')
  if (impact === 'broken') { level -= 1; why.push('rompe una URL o ficha pública') }
  if (proximity.key === 'imminent') { level -= 1; why.push(`cita ${proximity.label}`) }
  else if (proximity.key === 'past') { level += 1; why.push(`cita pasada (${proximity.label})`) }
  else if (proximity.key === 'upcoming') why.push(`cita ${proximity.label}`)
  const priority = level <= 0 ? 'P0' : level === 1 ? 'P1' : 'P2'
  return { priority, why }
}

// ---------------------------------------------------------------------------
// Enlaces al editor del Panel y a la página pública
// ---------------------------------------------------------------------------

const PANEL_ENTITY_PATHS = {
  brotherhood: 'hermandades',
  image: 'imagenes',
  step: 'pasos',
  band: 'bandas',
  march: 'marchas',
  agent: 'agentes',
  media: 'multimedia',
}

export function absolute(path) {
  return path ? (path.startsWith('http') ? path : `${SITE_URL}${path}`) : ''
}

// `lookup` da acceso a las filas de la instantánea (entities, events, outings…).
export function editorPath(type, id, lookup) {
  if (!id) return ''
  if (PANEL_ENTITY_PATHS[type]) return `/panel/${PANEL_ENTITY_PATHS[type]}/${id}`
  if (type === 'event') {
    const category = lookup.events.get(id)?.event_category
    if (category === 'crew_call') return `/panel/igualas-y-ensayos/${id}`
    if (category === 'concert') return `/panel/conciertos/${id}`
    return `/panel/acontecimientos/${id}`
  }
  if (type === 'outing') {
    const outing = lookup.outings.get(id)
    if (outing?.character === 'extraordinary') return `/panel/extraordinarias/${id}/general`
    if (outing?.brotherhood_entity_id) return `/panel/hermandades/${outing.brotherhood_entity_id}/salidas`
    return '/panel/agenda'
  }
  if (type === 'music_period') {
    const period = lookup.periods.get(id)
    if (period?.band_entity_id) return `/panel/bandas/${period.band_entity_id}/acompanamientos`
    if (period?.brotherhood_entity_id) return `/panel/hermandades/${period.brotherhood_entity_id}`
    return ''
  }
  if (type === 'cult') {
    const cult = lookup.cults.get(id)
    return cult?.brotherhood_entity_id ? `/panel/hermandades/${cult.brotherhood_entity_id}/cultos` : ''
  }
  if (type === 'music_position') return ''
  return ''
}

export function publicPath(type, id, lookup) {
  if (!id) return ''
  if (type === 'outing') {
    const outing = lookup.outings.get(id)
    if (outing?.status !== 'published') return ''
    const brotherhood = lookup.entities.get(outing.brotherhood_entity_id)
    if (brotherhood?.status === 'published' && brotherhood.slug) return `/hermandades/${brotherhood.slug}#salidas`
    return outing.character === 'extraordinary' ? '/extraordinarias' : ''
  }
  const entity = lookup.entities.get(id)
  if (!entity || entity.status !== 'published') return ''
  if (type === 'event' && lookup.events.get(id)?.event_category === 'crew_call') return crewEventDetailHref(entity.slug)
  return publicEntityHref(entity)
}

// Fecha de la cita a la que afecta una incidencia, para medir la proximidad.
export function actDateOf(type, id, lookup) {
  if (!id) return ''
  if (type === 'outing') return lookup.outings.get(id)?.outing_date || ''
  if (type === 'event') return lookup.events.get(id)?.event_date || ''
  if (type === 'cult') return lookup.cults.get(id)?.cult_date || ''
  return ''
}
