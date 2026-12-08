// Certificador editorial incremental (HC-AUTO-CORE-01A).
//
// Une dos fuentes de incidencias sobre el mismo alcance:
//   1. las 36 comprobaciones de lib/integrity (reutilizadas sin cambios), cuyas
//      incidencias se filtran a lo que ha cambiado;
//   2. las comprobaciones editoriales de ./checks.js.
// Después clasifica cada incidencia en P0/P1/P2 y le añade evidencia, propuesta y
// enlaces al editor del Panel y a la página pública. Nunca escribe datos.

import { buildIntegrityContext } from '../context.js'
import { INTEGRITY_CHECKS, runIntegrityChecks } from '../index.js'
import { ENTITY_TYPE_LABELS } from '../model.js'
import { certifierChecks } from './checks.js'
import { propagationChecks, propagationSummary } from './propagation.js'
import {
  CATEGORIES,
  PRIORITIES,
  UPCOMING_DAYS,
  absolute,
  actDateOf,
  classifyPriority,
  editorPath,
  proximityOf,
  publicPath,
} from './model.js'
import { buildEntityScope, buildWindowScope, DEFAULT_HORIZON_DAYS } from './scope.js'
import { buildMediaCrewPlan, serializeMediaCrewPlan } from './media-crews.js'

// Familia del encargo a la que pertenece cada comprobación de integridad.
export const INTEGRITY_CATEGORY = {
  'core.relation-wrong-type': 'relations',
  'core.relation-to-unpublished': 'publication',
  'core.relation-pending-between-published': 'publication',
  'core.relation-duplicate': 'duplicates',
  'core.image-step-brotherhood-mismatch': 'relations',
  'core.image-titular-of-several-brotherhoods': 'relations',
  'core.step-of-several-brotherhoods': 'relations',
  'core.possible-duplicate-in-brotherhood': 'duplicates',
  'core.march-possible-duplicate': 'duplicates',
  'core.cover-hidden': 'publication',
  'core.cover-ambiguous': 'publication',
  'core.brotherhood-out-of-scope': 'publication',
  'agenda.duplicate-outing': 'duplicates',
  'agenda.outing-dates-incoherent': 'event-contradictions',
  'agenda.outing-without-organizer': 'relations',
  'agenda.outing-brotherhood-not-public': 'publication',
  'agenda.outing-entity-not-public': 'publication',
  'agenda.upcoming-incomplete': 'agenda-practical',
  'agenda.preserved-url-unresolved': 'publication',
  'agenda.outing-out-of-scope': 'publication',
  'agenda.cult-image-not-of-brotherhood': 'relations',
  'music.period-wrong-type': 'relations',
  'music.period-band-without-name': 'publication',
  'music.period-band-not-public': 'publication',
  'music.period-step-not-of-brotherhood': 'relations',
  'music.period-dates-inverted': 'music',
  'music.period-current-but-ended': 'music',
  'music.period-current-before-start': 'music',
  'music.period-overlap-same-band': 'duplicates',
  'music.next-season-contradiction': 'music',
  'music.period-historic-without-end': 'music',
  'music.outing-assignment-duplicate': 'duplicates',
  'music.outing-band-not-public': 'publication',
  'music.outing-step-not-of-brotherhood': 'relations',
  'music.outing-position-empty': 'relations',
}

// Comprobaciones globales que no tienen sentido en un informe incremental: la
// cobertura agregada de portadas sigue en el informe semanal de integridad.
const INTEGRITY_EXCLUDED = new Set(['core.cover-coverage'])

// Comprobaciones cuyo fallo rompe una URL pública (suben un nivel de prioridad).
const BROKEN_IMPACT = new Set(['agenda.preserved-url-unresolved'])

function buildLookup(snapshot) {
  const map = (rows, key = 'id') => new Map((rows || []).map((row) => [row[key], row]))
  return {
    entities: map(snapshot.entities),
    events: map(snapshot.events, 'entity_id'),
    outings: map(snapshot.outings),
    periods: map(snapshot.music_accompaniment_periods),
    cults: map(snapshot.cults),
  }
}

function isPublicSubject(type, id, lookup) {
  if (!id) return true
  if (type === 'outing') return lookup.outings.get(id)?.status === 'published'
  if (type === 'music_period') return lookup.periods.get(id)?.status === 'published'
  if (type === 'cult') return lookup.cults.get(id)?.status === 'published'
  if (type === 'relation' || type === 'music_position' || type === 'url' || type === 'aggregate') return true
  return lookup.entities.get(id)?.status === 'published'
}

function nextActDates(snapshot, lookup, today) {
  const next = new Map()
  const consider = (brotherhoodId, date) => {
    if (!brotherhoodId || !date || date < today) return
    const current = next.get(brotherhoodId)
    if (!current || date < current) next.set(brotherhoodId, date)
  }
  for (const outing of snapshot.outings || []) if (outing.status === 'published') consider(outing.brotherhood_entity_id, outing.outing_date)
  for (const event of snapshot.events || []) if (lookup.entities.get(event.entity_id)?.status === 'published') consider(event.brotherhood_entity_id, event.event_date)
  return next
}

function buildScope(snapshot, options, today) {
  const request = options.scope || { kind: 'window', since: options.since }
  if (request.kind === 'entity') return buildEntityScope(snapshot, { entity: request.entity })
  if (!request.since) throw new Error('El modo ventana necesita una fecha de inicio (since).')
  return buildWindowScope(snapshot, { since: request.since, today, horizonDays: request.horizonDays ?? DEFAULT_HORIZON_DAYS })
}

export function runCertifier(snapshot, options = {}) {
  const ctx = buildIntegrityContext(snapshot, { mode: options.mode, today: options.today })
  const lookup = buildLookup(snapshot)
  const scope = buildScope(snapshot, options, ctx.today)
  const nextActs = nextActDates(snapshot, lookup, ctx.today)
  // Plan de fotos, escudos y cuadrillas (HC-MEDIA-AUTO-01): se calcula una vez
  // sobre toda la base y cada comprobación lo filtra a su alcance.
  const media = buildMediaCrewPlan(snapshot, { today: ctx.today })
  const cx = {
    ...ctx,
    scope,
    lookup,
    media,
    name: (id, fallback = '') => ctx.entityName(id, fallback),
    nextActDate: (brotherhoodId) => nextActs.get(brotherhoodId) || '',
  }

  const raw = []
  const coverage = []

  // 1 · Comprobaciones editoriales propias.
  // HC-PUBLISH-AUTO-01: propagación a las secciones públicas.
  for (const check of [...certifierChecks, ...propagationChecks]) {
    const base = { id: check.id, source: 'certificador', category: check.category, title: check.title }
    if (check.requires === 'full' && ctx.mode !== 'full') {
      coverage.push({ ...base, status: 'skipped', note: 'Requiere lectura completa (clave secreta): no se ha podido verificar.', inspected: 0, found: 0 })
      continue
    }
    try {
      const { issues, inspected } = check.run(cx)
      coverage.push({ ...base, status: 'ok', inspected, found: issues.length })
      for (const issue of issues) raw.push({ check, issue })
    } catch (error) {
      coverage.push({ ...base, status: 'failed', note: error instanceof Error ? error.message : String(error), inspected: 0, found: 0 })
    }
  }

  // Invalidación de caché (estática): la calcula quien lee el código del
  // repositorio (scripts/editorial-certifier.mjs) y llega en options.
  const wiring = options.propagationWiring || null
  coverage.push({
    id: 'publish.cache-invalidation',
    source: 'certificador',
    category: 'propagation',
    title: 'Invalidación de caché de cada editor (matriz de propagación)',
    status: wiring ? 'ok' : 'skipped',
    note: wiring
      ? (wiring.missing.length ? `Sin conectar: ${wiring.missing.map((item) => `${item.kind} → ${item.file}`).join('; ')}` : `${wiring.total} conexiones comprobadas en el código.`)
      : 'Solo se comprueba desde el script con acceso al código.',
    inspected: wiring?.total || 0,
    found: wiring?.missing.length || 0,
  })

  // 2 · Control de integridad reutilizado, filtrado al alcance.
  const integrity = runIntegrityChecks(snapshot, {
    mode: ctx.mode,
    today: ctx.today,
    generatedAt: 'certificador',
    checks: INTEGRITY_CHECKS.filter((check) => !INTEGRITY_EXCLUDED.has(check.id)),
  })
  const integrityIssuesByCheck = new Map()
  for (const issue of integrity.issues) {
    const list = integrityIssuesByCheck.get(issue.check) || []
    list.push(issue)
    integrityIssuesByCheck.set(issue.check, list)
  }
  for (const result of integrity.checks) {
    const all = integrityIssuesByCheck.get(result.id) || []
    const kept = all.filter((issue) => {
      // Una URL histórica rota es un invariante global: se informa en cualquier ventana.
      if (issue.entityType === 'url') return scope.kind === 'window'
      return scope.has(issue.entityId) || issue.related.some((id) => scope.has(id, ['direct']))
    })
    coverage.push({
      id: result.id,
      source: 'integridad',
      category: INTEGRITY_CATEGORY[result.id] || 'relations',
      title: result.title,
      status: result.status,
      note: result.note,
      inspected: null,
      found: kept.length,
      foundGlobal: all.length,
    })
    for (const issue of kept) {
      raw.push({
        check: { id: issue.check, category: INTEGRITY_CATEGORY[issue.check] || 'relations', title: issue.title, fix: issue.fix, severity: issue.severity },
        issue: { ...issue, impact: BROKEN_IMPACT.has(issue.check) ? 'broken' : '' },
      })
    }
  }

  // 3 · Prioridad, evidencia y enlaces.
  const enriched = raw.map(({ check, issue }) => {
    const severity = issue.severity || check.severity
    const type = issue.entityType
    const id = issue.entityId || ''
    // Una URL rota lo está hoy, sea cual sea la fecha del acto que la originó.
    const actDate = type === 'url' ? '' : (issue.actDate || actDateOf(type, id, lookup)
      || (issue.related || []).map((relatedId) => actDateOf('outing', relatedId, lookup) || actDateOf('event', relatedId, lookup)).find(Boolean)
      || '')
    const proximity = proximityOf(actDate, ctx.today)
    const isPublic = issue.isPublic ?? isPublicSubject(type, id, lookup)
    const { priority, why } = classifyPriority({ severity, isPublic, impact: issue.impact, proximity })
    // Una URL conservada se corrige en la salida que la originó.
    const editor = type === 'url'
      ? (issue.related || []).map((relatedId) => editorPath('outing', relatedId, lookup)).find(Boolean) || ''
      : issue.editorPath || editorPath(type, id, lookup) || issue.href || ''
    return {
      priority,
      priorityWhy: why,
      category: check.category,
      categoryLabel: CATEGORIES[check.category] || check.category,
      check: check.id,
      title: check.title,
      severity,
      entityType: type,
      entityLabel: ENTITY_TYPE_LABELS[type] || type,
      entityId: id,
      entityName: issue.entityName || '',
      evidence: issue.reason,
      proposal: issue.fix || check.fix,
      actDate,
      proximity: proximity.label,
      daysToAct: proximity.days,
      isPublic,
      scope: type === 'url' ? ['global'] : scope.reasonsOf(id),
      scopeNotes: scope.notesOf(id),
      editorUrl: absolute(editor),
      publicUrl: absolute(type === 'url' ? id : publicPath(type, id, lookup)),
      related: (issue.related || []).map(String),
    }
  })

  // La falta de hora o lugar de una cita lejana es lo normal (se publican en
  // Cuaresma o semanas antes): solo cuenta dentro de los próximos 30 días.
  const issues = enriched.filter((issue) => issue.check !== 'agenda.upcoming-incomplete' || (issue.daysToAct != null && issue.daysToAct <= UPCOMING_DAYS))
  const practical = coverage.find((item) => item.id === 'agenda.upcoming-incomplete')
  if (practical) {
    practical.found = issues.filter((issue) => issue.check === 'agenda.upcoming-incomplete').length
    practical.note = `Solo citas de los próximos ${UPCOMING_DAYS} días.`
  }

  const order = Object.fromEntries(PRIORITIES.map((priority, index) => [priority, index]))
  issues.sort((a, b) => (
    order[a.priority] - order[b.priority]
    || (a.daysToAct ?? 9999) - (b.daysToAct ?? 9999)
    || a.category.localeCompare(b.category)
    || a.entityName.localeCompare(b.entityName, 'es')
  ))

  const byType = {}
  const assetIds = new Set((snapshot.media_assets || []).map((asset) => asset.id))
  for (const id of scope.ids(['direct'])) {
    const type = lookup.entities.get(id)?.entity_type || (assetIds.has(id) && 'media')
      || (lookup.outings.has(id) && 'outing') || (lookup.periods.has(id) && 'music_period') || (lookup.cults.has(id) && 'cult') || 'relation'
    byType[type] = (byType[type] || 0) + 1
  }

  return {
    generatedAt: options.generatedAt || new Date().toISOString(),
    mode: ctx.mode,
    today: ctx.today,
    seasonYear: ctx.seasonYear,
    scope: {
      kind: scope.kind,
      since: scope.since || null,
      entityId: scope.entityId || null,
      entityName: scope.entityName || null,
      horizonDays: scope.horizonDays,
      direct: scope.ids(['direct']).length,
      context: scope.ids(['context']).filter((id) => !scope.has(id, ['direct'])).length,
      horizon: scope.ids(['horizon']).filter((id) => !scope.has(id, ['direct'])).length,
      directByType: byType,
    },
    counts: Object.fromEntries(Object.entries(snapshot).filter(([, value]) => Array.isArray(value)).map(([name, value]) => [name, value.length])),
    summary: {
      total: issues.length,
      byPriority: Object.fromEntries(PRIORITIES.map((priority) => [priority, issues.filter((issue) => issue.priority === priority).length])),
      byCategory: Object.fromEntries(Object.keys(CATEGORIES).map((category) => [category, issues.filter((issue) => issue.category === category).length])),
    },
    coverage,
    issues,
    // Propuestas operativas para toda la temporada (no solo el alcance): se
    // aplican a un toque en Panel → Datos → Fotos y cuadrillas.
    proposals: serializeMediaCrewPlan(media),
    // HC-PUBLISH-AUTO-01: registros canónicos del alcance por tipo y secciones
    // que alimentan según la matriz; y conexiones de invalidación sin cablear.
    propagation: {
      summary: propagationSummary(cx),
      wiringMissing: wiring ? wiring.missing.map(({ kind, file, expects }) => ({ kind, file, expects })) : null,
    },
  }
}

export function certifierExitCode(result, failOn = 'never') {
  if (failOn === 'never') return 0
  if (failOn === 'P0') return result.summary.byPriority.P0 ? 1 : 0
  if (failOn === 'P1') return result.summary.byPriority.P0 || result.summary.byPriority.P1 ? 1 : 0
  throw new Error(`Valor de --fail-on no válido: ${failOn} (usa never, P0 o P1)`)
}
