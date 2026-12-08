// Lectura de la instantánea del certificador. Solo SELECT, reutilizando la
// paginación del control de integridad (lib/integrity/snapshot.js).
//
// Son las tablas del control de integridad con las columnas de fecha
// (created_at / updated_at), que permiten el alcance incremental, más las que
// necesitan las comprobaciones editoriales: fuentes, igualás y escudos.
// Con el volumen actual (≈5.000 entidades, ≈12.000 fuentes) son unas 60 peticiones.

import { relationTargetColumns } from '../../sources/relation-target.js'
import { INTEGRITY_TABLES, loadTableRows } from '../snapshot.js'

export const CERTIFIER_TABLES = {
  ...INTEGRITY_TABLES,
  entities: 'id, entity_type, name, slug, status, created_at, updated_at',
  // HC-MEDIA-AUTO-01: orden y encuadre de las portadas, medidas, crédito y
  // procedencia (misma regla que open_media_provenance_is_valid).
  entity_media: `${INTEGRITY_TABLES.entity_media}, sort_order, focus_x, focus_y, mobile_focus_x, mobile_focus_y, fit_mode`,
  media_assets: `${INTEGRITY_TABLES.media_assets}, title, author_name, source_name, source_url, rights_holder, license, alt_text, permission_notes, width_px, height_px, created_at, updated_at`,
  brotherhood_images: `${INTEGRITY_TABLES.brotherhood_images}, created_at`,
  brotherhood_steps: `${INTEGRITY_TABLES.brotherhood_steps}, created_at`,
  image_steps: `${INTEGRITY_TABLES.image_steps}, created_at`,
  music_accompaniment_periods: `${INTEGRITY_TABLES.music_accompaniment_periods}, created_at, updated_at`,
  outings: `${INTEGRITY_TABLES.outings}, created_at, updated_at`,
  outing_music_positions: `${INTEGRITY_TABLES.outing_music_positions}, created_at, updated_at`,
  outing_music_assignments: `${INTEGRITY_TABLES.outing_music_assignments}, created_at`,
  cults: `${INTEGRITY_TABLES.cults}, cult_date, created_at`,
  brotherhoods: 'entity_id, municipality_id, crest_path',
  bands: 'entity_id, municipality_id',
  events: 'entity_id, event_category, event_type, event_date, event_date_text, start_time, end_time, event_status, brotherhood_entity_id, municipality_id, place_id, created_at, updated_at',
  // HC-PUBLISH-AUTO-01: Bandas de cada concierto (propagación a Agenda y Bandas).
  concert_event_bands: 'id, event_entity_id, band_entity_id, is_primary, status, created_at, updated_at',
  crew_event_steps: 'id, event_entity_id, step_entity_id, is_primary, sort_order, status, created_at, updated_at',
  crew_event_agents: 'id, event_entity_id, agent_entity_id, role_name, status, created_at, updated_at',
  step_personnel_periods: 'id, step_entity_id, agent_entity_id, role_name, is_current, date_from, date_from_text, year_from, date_to, year_to, status, created_at, updated_at',
  image_authorships: 'id, image_entity_id, agent_entity_id, authorship_type, status, date_to, created_at',
  sources: 'id, url',
  source_links: ['id', 'source_id', 'entity_id', 'outing_id', 'music_accompaniment_period_id', 'scope', 'created_at', ...relationTargetColumns].join(', '),
}

const ORDER_COLUMNS = { brotherhoods: 'entity_id', bands: 'entity_id', events: 'entity_id' }

export async function loadCertifierSnapshot(client, { mode = 'public', preservedPaths = [], preservedRedirects = [], tables = CERTIFIER_TABLES } = {}) {
  const entries = []
  // Secuencial por tabla para no superar el límite de conexiones de PostgREST.
  for (const [table, columns] of Object.entries(tables)) {
    entries.push([table, await loadTableRows(client, table, columns, { orderBy: ORDER_COLUMNS[table] || 'id' })])
  }
  return { mode, preservedPaths: [...preservedPaths], preservedRedirects: [...preservedRedirects], ...Object.fromEntries(entries) }
}
