// HC-EDITORIAL-INBOX-01 · Textos y estados de la Bandeja editorial.
//
// Módulo puro, sin dependencias de servidor: lo usan la página, el componente
// de cliente y las pruebas.

export const INBOX_PATH = '/panel/editorial'

// Estados de una propuesta. «conflicto» no es un estado: es una marca que se
// superpone (una propuesta pendiente puede tener conflictos).
export const PROPOSAL_STATES = Object.freeze({
  pending: { label: 'Pendiente', short: 'Pendiente' },
  approved: { label: 'Aprobada', short: 'Aprobada' },
  postponed: { label: 'Aplazada', short: 'Aplazada' },
  rejected: { label: 'Rechazada', short: 'Rechazada' },
  published: { label: 'Publicada', short: 'Publicada' },
})

// Decisiones que puede tomar el administrador. «pending» deshace una decisión.
export const DECISION_STATES = Object.freeze(['approved', 'rejected', 'postponed', 'pending'])

export const DECISION_VERBS = Object.freeze({
  approved: 'aprobada',
  rejected: 'rechazada',
  postponed: 'aplazada',
  pending: 'devuelta a pendientes',
  edited: 'editada',
})

// Filtro de estado de la página (valor de ?estado=).
export const STATE_FILTERS = Object.freeze([
  ['pendientes', 'Pendientes'],
  ['conflictos', 'Con conflictos'],
  ['aprobadas', 'Aprobadas'],
  ['aplazadas', 'Aplazadas'],
  ['rechazadas', 'Rechazadas'],
  ['publicadas', 'Publicadas'],
  ['todas', 'Todas'],
])

export const DATE_FILTERS = Object.freeze([
  ['', 'Cualquier fecha'],
  ['1', 'Últimas 24 horas'],
  ['7', 'Últimos 7 días'],
  ['30', 'Últimos 30 días'],
])

// Tipo de contenido de cada propuesta, a partir de la tabla de su fila principal.
export const KIND_LABELS = Object.freeze({
  music_accompaniment_periods: 'Acompañamiento musical',
  outing_music_positions: 'Música de una salida',
  outing_music_assignments: 'Banda en una salida',
  bands: 'Ficha de Banda',
  band_names: 'Nombre de Banda',
  band_agents: 'Persona de una Banda',
  band_premieres: 'Estreno de marcha',
  band_releases: 'Disco',
  band_release_tracks: 'Pistas de un disco',
  band_release_sources: 'Fuentes de un disco',
  marches: 'Marcha',
  march_authors: 'Autoría de marcha',
  agents: 'Persona',
  heritage_assets: 'Patrimonio',
  heritage_interventions: 'Intervención patrimonial',
  entities: 'Ficha',
  outings: 'Salida',
  outing_entities: 'Salida · relación',
  events: 'Acto',
  cults: 'Culto',
  cult_occurrences: 'Edición de culto',
  crew_event_steps: 'Igualá · Paso',
  crew_event_agents: 'Igualá · capataz',
  concert_event_bands: 'Concierto · Banda',
  places: 'Lugar',
  source_links: 'Fuente de un dato',
  sources: 'Fuente',
})

export function kindLabel(table) {
  return KIND_LABELS[table] || table
}

export const OPERATION_LABELS = Object.freeze({
  insert: 'Nuevo',
  update: 'Cambia un dato',
  reuse: 'Ya existe',
})

// Nombres legibles de las columnas que se muestran en «antes / ahora».
export const COLUMN_LABELS = Object.freeze({
  band_entity_id: 'Banda',
  brotherhood_entity_id: 'Hermandad',
  step_entity_id: 'Paso',
  entity_id: 'Ficha',
  march_entity_id: 'Marcha',
  agent_entity_id: 'Persona',
  target_entity_id: 'Bien',
  parent_entity_id: 'Pertenece a',
  premiered_by_band_entity_id: 'Estrenada por',
  municipality_id: 'Localidad',
  outing_id: 'Salida',
  release_id: 'Disco',
  music_position_id: 'Puesto musical',
  position: 'Posición',
  position_label: 'Puesto',
  position_code: 'Código del puesto',
  outing_type: 'Jornada',
  year_from: 'Desde (año)',
  year_to: 'Hasta (año)',
  date_from_text: 'Desde (texto)',
  date_to_text: 'Hasta (texto)',
  is_current: 'Vigente',
  notes: 'Notas',
  description: 'Descripción',
  summary: 'Resumen',
  name: 'Nombre',
  title: 'Título',
  status: 'Estado',
  public_band_name: 'Nombre público de la Banda',
  public_brotherhood_name: 'Nombre público de la Hermandad',
  public_step_name: 'Nombre público del Paso',
  band_type: 'Tipo de formación',
  release_type: 'Tipo de disco',
  release_year: 'Año',
  external_url: 'Enlace',
  composition_year: 'Año de composición',
  premiere_date: 'Fecha de estreno',
  music_type: 'Tipo de música',
  role_name: 'Cargo',
  author_role: 'Autoría',
  name_type: 'Tipo de nombre',
  asset_type: 'Tipo de bien',
  intervention_type: 'Tipo de intervención',
  discipline: 'Disciplina',
  agent_kind: 'Tipo de persona',
  participation_mode: 'Participación',
  sequence_no: 'Orden',
  slug: 'Dirección',
  entity_type: 'Tipo de ficha',
  scope: 'Ámbito',
  url: 'Dirección',
  source_type: 'Tipo de fuente',
})

export function columnLabel(column) {
  return COLUMN_LABELS[column] || column.replace(/_/g, ' ')
}

export function stateLabel(state) {
  return PROPOSAL_STATES[state]?.label || state
}
