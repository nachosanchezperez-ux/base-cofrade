// Alcance incremental del certificador.
//
// Tres modos:
//   * ventana  → filas creadas o modificadas desde `since` (últimas 24 h, 7 días o
//                una fecha). Se añade el «horizonte»: citas publicadas de los
//                próximos días, porque su urgencia nace del calendario, no de una
//                edición;
//   * entidad  → una entidad concreta y todo lo que cuelga de ella.
//
// Cada id entra con un motivo:
//   * direct   → la propia fila es nueva o se ha modificado;
//   * context  → la entidad gana visibilidad por una fila nueva relacionada
//                (p. ej. la Hermandad de una igualá recién creada);
//   * horizon  → cita publicada en los próximos días (solo modo ventana).
// Cada comprobación decide qué motivos le interesan.

import { relationTarget } from '../../sources/relation-target.js'
import { daysBetween } from './model.js'

export const DEFAULT_HORIZON_DAYS = 14

const WINDOW_PATTERN = /^(\d+)\s*([hd])$/i

// Convierte «24h», «7d», «2026-11-30» o un ISO completo en un instante ISO.
export function resolveSince(value, now = new Date()) {
  const text = String(value || '').trim()
  if (!text) throw new Error('Falta el inicio del periodo (--since).')
  const relative = WINDOW_PATTERN.exec(text)
  if (relative) {
    const amount = Number(relative[1])
    const unitMs = relative[2].toLowerCase() === 'h' ? 3_600_000 : 86_400_000
    return new Date(now.getTime() - amount * unitMs).toISOString()
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    // Medianoche en Madrid: invierno UTC+1, verano UTC+2. Se resta el desfase real.
    const probe = new Date(`${text}T12:00:00Z`)
    const madridHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }).format(probe))
    const offsetHours = madridHour - 12
    return new Date(Date.parse(`${text}T00:00:00Z`) - offsetHours * 3_600_000).toISOString()
  }
  const parsed = Date.parse(text)
  if (Number.isNaN(parsed)) throw new Error(`Inicio no válido: ${text} (usa 24h, 7d, AAAA-MM-DD o una fecha ISO).`)
  return new Date(parsed).toISOString()
}

function changedSince(row, since) {
  return [row.created_at, row.updated_at].some((value) => value && Date.parse(value) >= Date.parse(since))
}

function createdSince(row, since) {
  return Boolean(row.created_at && Date.parse(row.created_at) >= Date.parse(since))
}

class ScopeBuilder {
  constructor() {
    this.items = new Map()
  }

  add(id, reason, note) {
    if (!id) return
    const key = String(id)
    const entry = this.items.get(key) || { reasons: new Set(), notes: new Set() }
    entry.reasons.add(reason)
    if (note) entry.notes.add(note)
    this.items.set(key, entry)
  }

  build(meta) {
    const reasonsOf = (id) => this.items.get(String(id))?.reasons || new Set()
    return {
      ...meta,
      size: this.items.size,
      has: (id, reasons) => {
        if (!id) return false
        const found = reasonsOf(id)
        if (!reasons) return found.size > 0
        return reasons.some((reason) => found.has(reason))
      },
      reasonsOf: (id) => [...reasonsOf(id)],
      notesOf: (id) => [...(this.items.get(String(id))?.notes || [])],
      ids: (reasons) => [...this.items.entries()]
        .filter(([, entry]) => !reasons || reasons.some((reason) => entry.reasons.has(reason)))
        .map(([id]) => id),
    }
  }
}

const rows = (snapshot, name) => snapshot[name] || []

// Filas que relacionan dos entidades: al crearse, ambas ganan contexto.
const LINK_TABLES = [
  ['brotherhood_images', 'brotherhood_entity_id', 'image_entity_id'],
  ['brotherhood_steps', 'brotherhood_entity_id', 'step_entity_id'],
  ['image_steps', 'image_entity_id', 'step_entity_id'],
  ['image_authorships', 'image_entity_id', 'agent_entity_id'],
]

export function buildWindowScope(snapshot, { since, today, horizonDays = DEFAULT_HORIZON_DAYS }) {
  const scope = new ScopeBuilder()
  const entities = new Map(rows(snapshot, 'entities').map((entity) => [entity.id, entity]))

  for (const entity of rows(snapshot, 'entities')) {
    if (changedSince(entity, since)) scope.add(entity.id, 'direct', createdSince(entity, since) ? 'alta' : 'modificada')
  }
  for (const event of rows(snapshot, 'events')) {
    if (!changedSince(event, since)) continue
    scope.add(event.entity_id, 'direct', createdSince(event, since) ? 'alta' : 'modificada')
    scope.add(event.brotherhood_entity_id, 'context', 'acto nuevo o modificado')
  }
  for (const outing of rows(snapshot, 'outings')) {
    if (!changedSince(outing, since)) continue
    scope.add(outing.id, 'direct', createdSince(outing, since) ? 'alta' : 'modificada')
    scope.add(outing.brotherhood_entity_id, 'context', 'salida nueva o modificada')
  }
  for (const period of rows(snapshot, 'music_accompaniment_periods')) {
    if (!changedSince(period, since)) continue
    scope.add(period.id, 'direct', createdSince(period, since) ? 'alta' : 'modificada')
    scope.add(period.brotherhood_entity_id, 'context', 'acompañamiento nuevo o modificado')
    scope.add(period.band_entity_id, 'context', 'acompañamiento nuevo o modificado')
    scope.add(period.step_entity_id, 'context', 'acompañamiento nuevo o modificado')
  }
  for (const cult of rows(snapshot, 'cults')) {
    if (!changedSince(cult, since)) continue
    scope.add(cult.id, 'direct', 'alta')
    scope.add(cult.brotherhood_entity_id, 'context', 'culto nuevo')
  }
  for (const [table, a, b] of LINK_TABLES) {
    for (const row of rows(snapshot, table)) {
      if (!changedSince(row, since)) continue
      scope.add(row.id, 'direct', 'relación nueva')
      scope.add(row[a], 'context', 'relación nueva')
      scope.add(row[b], 'context', 'relación nueva')
    }
  }
  for (const link of rows(snapshot, 'source_links')) {
    const target = relationTarget(link)
    if (target?.id && changedSince(link, since)) scope.add(target.id, 'direct', 'fuente de relación nueva')
  }
  for (const row of [...rows(snapshot, 'crew_event_steps'), ...rows(snapshot, 'crew_event_agents')]) {
    if (!changedSince(row, since)) continue
    scope.add(row.event_entity_id, 'direct', 'composición de la convocatoria modificada')
    scope.add(row.step_entity_id, 'context', 'convocatoria nueva o modificada')
  }
  for (const row of rows(snapshot, 'step_personnel_periods')) {
    if (changedSince(row, since)) scope.add(row.step_entity_id, 'context', 'responsable nuevo o modificado')
  }
  // Una foto nueva o modificada (HC-MEDIA-AUTO-01) pone en revisión las fichas
  // que la usan: entity_media no tiene fechas, pero media_assets sí.
  const changedAssets = new Set()
  for (const asset of rows(snapshot, 'media_assets')) {
    if (!changedSince(asset, since)) continue
    changedAssets.add(asset.id)
    scope.add(asset.id, 'direct', createdSince(asset, since) ? 'foto nueva' : 'foto modificada')
  }
  for (const link of rows(snapshot, 'entity_media')) {
    if (changedAssets.has(link.media_asset_id)) scope.add(link.entity_id, 'context', 'foto nueva o modificada')
  }
  for (const position of rows(snapshot, 'outing_music_positions')) {
    if (changedSince(position, since)) scope.add(position.outing_id, 'direct', 'música de la salida modificada')
  }
  const positionOuting = new Map(rows(snapshot, 'outing_music_positions').map((position) => [position.id, position.outing_id]))
  for (const assignment of rows(snapshot, 'outing_music_assignments')) {
    if (changedSince(assignment, since)) scope.add(positionOuting.get(assignment.music_position_id), 'direct', 'música de la salida modificada')
  }

  // Horizonte: citas publicadas de hoy a hoy + N días.
  if (horizonDays > 0) {
    const inHorizon = (date) => {
      const days = daysBetween(today, date)
      return days != null && days >= 0 && days <= horizonDays
    }
    for (const outing of rows(snapshot, 'outings')) {
      if (outing.status === 'published' && inHorizon(outing.outing_date)) scope.add(outing.id, 'horizon')
    }
    for (const event of rows(snapshot, 'events')) {
      if (entities.get(event.entity_id)?.status === 'published' && inHorizon(event.event_date)) scope.add(event.entity_id, 'horizon')
    }
  }

  return scope.build({ kind: 'window', since, horizonDays })
}

// Una entidad concreta (id o slug) con todo lo que cuelga de ella.
export function buildEntityScope(snapshot, { entity: wanted }) {
  const all = rows(snapshot, 'entities')
  const target = all.find((entity) => entity.id === wanted) || all.find((entity) => entity.slug === wanted)
  if (!target) throw new Error(`No existe ninguna entidad con id o slug «${wanted}» en la lectura (en modo público, solo se ven las publicadas).`)
  const id = target.id
  const scope = new ScopeBuilder()
  scope.add(id, 'direct', 'entidad solicitada')

  for (const [table, a, b] of LINK_TABLES) {
    for (const row of rows(snapshot, table)) {
      if (row[a] !== id && row[b] !== id) continue
      scope.add(row.id, 'direct', 'relación de la entidad')
      scope.add(row[a] === id ? row[b] : row[a], 'context', 'relacionada')
    }
  }
  for (const event of rows(snapshot, 'events')) {
    if (event.entity_id === id || event.brotherhood_entity_id === id) scope.add(event.entity_id, 'direct', 'acto de la entidad')
  }
  for (const row of [...rows(snapshot, 'crew_event_steps'), ...rows(snapshot, 'crew_event_agents')]) {
    if (row.event_entity_id === id || row.step_entity_id === id || row.agent_entity_id === id) scope.add(row.event_entity_id, 'direct', 'convocatoria de la entidad')
  }
  const outingIds = new Set(rows(snapshot, 'outing_entities').filter((row) => row.entity_id === id).map((row) => row.outing_id))
  for (const outing of rows(snapshot, 'outings')) {
    if (outing.id === id || outing.brotherhood_entity_id === id || outingIds.has(outing.id)) scope.add(outing.id, 'direct', 'salida de la entidad')
  }
  for (const period of rows(snapshot, 'music_accompaniment_periods')) {
    if ([period.id, period.brotherhood_entity_id, period.band_entity_id, period.step_entity_id].includes(id)) scope.add(period.id, 'direct', 'acompañamiento de la entidad')
  }
  for (const cult of rows(snapshot, 'cults')) {
    if (cult.brotherhood_entity_id === id || cult.image_entity_id === id) scope.add(cult.id, 'direct', 'culto de la entidad')
  }
  return scope.build({ kind: 'entity', entityId: id, entityName: target.name, horizonDays: 0 })
}
