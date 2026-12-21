// HC-PUBLISH-AUTO-01 · Comprobación de propagación editorial.
//
// Completa al certificador con lo que el control de integridad no veía: si un
// registro canónico publicado llega de verdad a las secciones públicas que le
// corresponden según la matriz (lib/publication/propagation-matrix.js).
//
// No repite comprobaciones existentes: el estado de publicación de las fichas
// enlazadas (editorial.publication, editorial.crew-link-not-public,
// core.relation-to-unpublished), los duplicados de igualás, salidas y periodos
// (editorial.crew-call-duplicate, agenda.duplicate-outing,
// music.period-overlap-same-band) y los estados temporales
// (agenda.outing-dates-incoherent, music.period-current-*, editorial.event-contradiction)
// siguen en sus comprobaciones. Aquí se añaden:
//   * publish.invisible            → publicado, pero ninguna sección puede mostrarlo;
//   * publish.capataz-propagation  → cambio de capataz que no ha llegado a las igualás;
//   * publish.concert-duplicate    → el mismo concierto publicado dos veces.
// Y, fuera de los datos, la auditoría de invalidación de caché (auditPropagationWiring).

import { groupBy, normalizeName } from '../model.js'
import { KINDS, SECTIONS, sectionsOf } from '../../publication/propagation-matrix.js'

const INACTIVE = new Set(['cancelled', 'suspended', 'postponed'])

function sectionList(kind) {
  return sectionsOf(kind).map((section) => SECTIONS[section].label).join(', ')
}

function municipalityContext(cx) {
  const municipalities = new Map(cx.rows('municipalities').map((row) => [row.id, row]))
  const brotherhoods = new Map(cx.rows('brotherhoods').map((row) => [row.entity_id, row]))
  const bands = new Map(cx.rows('bands').map((row) => [row.entity_id, row]))
  return { municipalities, brotherhoods, bands }
}

// Misma cadena que las lecturas públicas: localidad del acto → (lugar) →
// Hermandad → Banda principal (solo conciertos). Sin localidad conocida pero con
// lugar, no se puede decidir sin leer places: se da por buena.
function effectiveProvince(event, context, primaryBandId = '') {
  const id = event.municipality_id
    || context.brotherhoods.get(event.brotherhood_entity_id)?.municipality_id
    || (primaryBandId && context.bands.get(primaryBandId)?.municipality_id)
    || ''
  if (!id) return event.place_id ? 'unknown' : ''
  return context.municipalities.get(id)?.province || ''
}

function invisibleReason(province) {
  if (province === 'unknown' || province === 'Sevilla') return ''
  return province ? `su localidad es de la provincia de ${province}` : 'no tiene localidad (ni la del acto, ni la del lugar, ni la de su Hermandad)'
}

export const propagationChecks = [
  {
    id: 'publish.invisible',
    category: 'propagation',
    severity: 'error',
    reasons: ['direct', 'horizon'],
    title: 'Publicado, pero no llega a ninguna sección pública',
    fix: 'Completar el dato que exige la web (localidad) o despublicar si está fuera del ámbito de Hilo Cofrade.',
    run(cx) {
      const context = municipalityContext(cx)
      const concertBands = groupBy(cx.rows('concert_event_bands').filter((row) => row.status === 'published'), (row) => row.event_entity_id)
      const issues = []
      let inspected = 0
      for (const event of cx.rows('events')) {
        if (!['crew_call', 'concert'].includes(event.event_category)) continue
        const entity = cx.lookup.entities.get(event.entity_id)
        if (entity?.status !== 'published' || !entity.slug || !cx.scope.has(event.entity_id, this.reasons)) continue
        inspected += 1
        const kind = event.event_category === 'crew_call' ? 'iguala' : 'concierto'
        const reasons = []
        let primaryBand = ''
        if (kind === 'concierto') {
          const links = (concertBands.get(event.entity_id) || []).filter((row) => cx.isPublic(row.band_entity_id))
          primaryBand = (links.find((row) => row.is_primary) || links[0])?.band_entity_id || ''
          // Desde HC-MOBILE-AGENDA-01 la web publica también los conciertos sin
          // Banda (coros, villancicos): ya no es motivo para descartarlos.
        }
        const outside = invisibleReason(effectiveProvince(event, context, primaryBand))
        if (outside) reasons.push(outside)
        if (!reasons.length) continue
        issues.push({
          entityType: 'event', entityId: event.entity_id, entityName: entity.name,
          impact: 'broken',
          reason: `${KINDS[kind].label}: ${reasons.join(' y ')}. La web lo descarta y no aparece en: ${sectionList(kind)}.`,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'publish.capataz-propagation',
    category: 'propagation',
    severity: 'warning',
    reasons: ['direct', 'horizon'],
    title: 'Cambio de capataz que no ha llegado a las próximas igualás',
    fix: 'Revisar la convocatoria: si el capataz vigente del Paso es quien convoca, actualizar el capataz de la igualá (Panel → Igualás).',
    run(cx) {
      const issues = []
      let inspected = 0
      const isCapataz = (role) => normalizeName(role).includes('capataz')
      const current = groupBy(
        cx.rows('step_personnel_periods').filter((row) => row.status === 'published' && row.is_current && isCapataz(row.role_name) && cx.isPublic(row.agent_entity_id)),
        (row) => row.step_entity_id,
      )
      const agentsByEvent = groupBy(cx.rows('crew_event_agents').filter((row) => row.status === 'published' && isCapataz(row.role_name)), (row) => row.event_entity_id)
      const events = new Map(cx.rows('events').map((row) => [row.entity_id, row]))
      for (const link of cx.rows('crew_event_steps')) {
        if (link.status !== 'published') continue
        const event = events.get(link.event_entity_id)
        if (!event || event.event_category !== 'crew_call' || INACTIVE.has(event.event_status)) continue
        if (!event.event_date || event.event_date < cx.today || !cx.isPublic(event.entity_id)) continue
        const periods = current.get(link.step_entity_id) || []
        if (!periods.length) continue
        // Entra si cambió la convocatoria, el Paso o su capataz vigente.
        const touched = cx.scope.has(event.entity_id, this.reasons) || cx.scope.has(link.step_entity_id, ['direct'])
          || periods.some((period) => cx.scope.has(period.id, ['direct']) || cx.scope.has(period.agent_entity_id, ['direct']))
        if (!touched) continue
        const assigned = (agentsByEvent.get(event.entity_id) || []).map((row) => row.agent_entity_id)
        if (!assigned.length) continue // «Sin capataz» ya lo cubre editorial.crew-call-incomplete.
        inspected += 1
        const currentIds = periods.map((period) => period.agent_entity_id)
        if (assigned.some((id) => currentIds.includes(id))) continue
        issues.push({
          entityType: 'event', entityId: event.entity_id, entityName: cx.name(event.entity_id),
          reason: `${event.event_date} · ${cx.name(link.step_entity_id, 'Paso')}: la convocatoria indica ${assigned.map((id) => cx.name(id, 'capataz sin ficha')).join(' y ')}, pero el capataz vigente del Paso es ${currentIds.map((id) => cx.name(id)).join(' y ')}. La ficha del Paso y la de la Hermandad ya muestran el cambio; Igualás y la portada no.`,
          related: [link.step_entity_id, ...currentIds, ...assigned],
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'publish.concert-duplicate',
    category: 'propagation',
    severity: 'warning',
    reasons: ['direct', 'horizon'],
    title: 'El mismo concierto publicado dos veces',
    fix: 'Conservar una ficha, mover a ella las bandas y fuentes y archivar la otra (la Agenda y la Banda lo muestran dos veces).',
    run(cx) {
      const bands = groupBy(cx.rows('concert_event_bands').filter((row) => row.status === 'published'), (row) => row.event_entity_id)
      const concerts = cx.rows('events').filter((event) => event.event_category === 'concert' && event.event_date && cx.isPublic(event.entity_id) && !INACTIVE.has(event.event_status))
      const byKey = groupBy(concerts.flatMap((event) => (bands.get(event.entity_id) || []).map((link) => ({ event, key: `${event.event_date}|${String(event.start_time || '').slice(0, 5)}|${link.band_entity_id}` }))), (item) => item.key)
      const issues = []
      const seen = new Set()
      let inspected = 0
      for (const [key, items] of byKey) {
        const ids = [...new Set(items.map((item) => item.event.entity_id))]
        if (ids.length < 2) continue
        inspected += 1
        if (!ids.some((id) => cx.scope.has(id, this.reasons))) continue
        const pair = ids.slice().sort().join('|')
        if (seen.has(pair)) continue
        seen.add(pair)
        const [date, time, bandId] = key.split('|')
        issues.push({
          entityType: 'event', entityId: ids[0], entityName: cx.name(ids[0]),
          reason: `${date}${time ? ` ${time}` : ''} · ${cx.name(bandId, 'Banda')}: también publicado como «${ids.slice(1).map((id) => cx.name(id)).join('», «')}».`,
          related: ids.slice(1),
        })
      }
      return { issues, inspected }
    },
  },
]

// ── Auditoría estática de invalidación ──────────────────────────────────────
// Qué editor del Panel guarda cada tipo y qué debe llamar para que el cambio
// llegue a todas sus secciones. Se comprueba leyendo el código (el certificador
// la recibe ya calculada desde scripts/editorial-certifier.mjs y las pruebas).
export const PROPAGATION_WIRING = [
  { kind: 'iguala', file: 'app/panel/(protected)/igualas-y-ensayos/actions.js', expects: "revalidatePublication(['iguala'])" },
  { kind: 'iguala', file: 'app/panel/(protected)/igualas-y-ensayos/quick-actions.js', expects: "revalidatePublication(['iguala'])" },
  { kind: 'iguala', file: 'app/panel/(protected)/igualas-y-ensayos/photo-actions.js', expects: "revalidatePublication(['iguala'])" },
  { kind: 'culto', file: 'app/panel/(protected)/hermandades/[id]/actions.js', expects: "['culto']" },
  { kind: 'culto', file: 'app/panel/(protected)/hermandades/[id]/cultos/schedule-actions.js', expects: "revalidatePublication(['culto'])" },
  { kind: 'culto', file: 'lib/panel/revalidate-agenda.js', expects: "revalidateTag('public-agenda'" },
  { kind: 'procesion', file: 'lib/panel/revalidate-outings.js', expects: 'revalidatePublication([...kinds])' },
  { kind: 'extraordinaria', file: 'lib/panel/revalidate-outings.js', expects: "'extraordinaria'" },
  { kind: 'concierto', file: 'app/panel/(protected)/conciertos/actions.js', expects: "revalidatePublication(['concierto'])" },
  { kind: 'concierto', file: 'lib/supabase/public-directory-cache.js', expects: "tags: ['public-concert-events']" },
  { kind: 'cambio_musical', file: 'app/panel/(protected)/bandas/[id]/actions.js', expects: "['cambio_musical']" },
  { kind: 'cambio_musical', file: 'app/panel/(protected)/pasos/[id]/actions.js', expects: "['cambio_musical']" },
  { kind: 'estreno_patrimonial', file: 'app/panel/(protected)/hermandades/[id]/actions.js', expects: "['estreno_patrimonial']" },
  { kind: 'restauracion', file: 'app/panel/(protected)/hermandades/[id]/actions.js', expects: "['restauracion']" },
  { kind: 'restauracion', file: 'app/panel/(protected)/imagenes/[id]/intervenciones/actions.js', expects: "revalidatePublication(['restauracion'])" },
  { kind: 'restauracion', file: 'app/panel/(protected)/bandas/[id]/actions.js', expects: "['restauracion']" },
  { kind: 'estreno_marcha', file: 'app/panel/(protected)/bandas/[id]/actions.js', expects: "['estreno_marcha']" },
  { kind: 'estreno_marcha', file: 'app/panel/(protected)/marchas/actions.js', expects: "revalidatePublication(['estreno_marcha'])" },
  { kind: 'cambio_capataz', file: 'app/panel/(protected)/pasos/[id]/actions.js', expects: "['cambio_capataz']" },
  { kind: '*', file: 'app/panel/(protected)/datos/importar/actions.js', expects: 'revalidatePublicationForRecords(' },
  { kind: '*', file: 'lib/supabase/agenda-cofrade.js', expects: "tags: ['public-agenda']" },
]

/** readFile(path) → contenido o null. Devuelve qué conexiones faltan. */
export function auditPropagationWiring(readFile) {
  const results = PROPAGATION_WIRING.map((item) => {
    const source = readFile(item.file)
    return { ...item, ok: typeof source === 'string' && source.includes(item.expects), missingFile: source == null }
  })
  return {
    total: results.length,
    missing: results.filter((item) => !item.ok),
    kinds: [...new Set(results.map((item) => item.kind))],
  }
}

// ── Resumen de propagación del alcance ──────────────────────────────────────
// Cuántos registros canónicos del alcance hay por tipo y a cuántas secciones
// llegan según la matriz (las incidencias de arriba dicen cuáles no llegan).
export function propagationSummary(cx) {
  const counts = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, 0]))
  const has = (id) => cx.scope.has(id, ['direct'])
  for (const event of cx.rows('events')) {
    if (!has(event.entity_id) || !cx.isPublic(event.entity_id)) continue
    if (event.event_category === 'crew_call') counts.iguala += 1
    if (event.event_category === 'concert') counts.concierto += 1
  }
  for (const outing of cx.rows('outings')) {
    if (!has(outing.id) || outing.status !== 'published') continue
    counts[outing.character === 'extraordinary' ? 'extraordinaria' : 'procesion'] += 1
  }
  for (const cult of cx.rows('cults')) if (has(cult.id) && cult.status === 'published') counts.culto += 1
  for (const period of cx.rows('music_accompaniment_periods')) if (has(period.id) && period.status === 'published') counts.cambio_musical += 1
  for (const period of cx.rows('step_personnel_periods')) if (has(period.id) && period.status === 'published') counts.cambio_capataz += 1
  return Object.entries(counts).map(([kind, records]) => ({
    kind,
    label: KINDS[kind].label,
    records,
    sections: sectionsOf(kind).length,
    reach: records * sectionsOf(kind).length,
    observed: ['estreno_patrimonial', 'restauracion', 'estreno_marcha'].includes(kind) ? 'sin lectura en el certificador' : 'sí',
  }))
}
