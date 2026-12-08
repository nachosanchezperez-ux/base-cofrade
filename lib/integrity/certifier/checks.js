// Comprobaciones editoriales propias del certificador. Completan las de
// lib/integrity (que se reutilizan tal cual desde index.js) con las familias del
// encargo que el control de integridad no cubría: fuentes, relaciones mínimas,
// fotografía reutilizable de pasos, escudos, igualás, contratos que vencen,
// contradicciones de actos y publicación.
//
// Los criterios de fuentes, escudos, relaciones mínimas y capataces son los de
// Datos → Salud (lib/panel/data-health.js), aplicados solo al alcance incremental.

import { blank, groupBy, intOrNull, isCurrentRelation, normalizeName, yearOf } from '../model.js'
import { canonicalSemanaSantaDay } from '../../music-changes.js'
import { relationSourceIssues } from './relation-sources.js'
import { REUSABLE_RIGHTS } from './media-crews.js'

// Mismos derechos que la web acepta para mostrar una fotografía (core.cover-hidden).
export { REUSABLE_RIGHTS }

// Página del Panel donde se aplican a un toque las propuestas de HC-MEDIA-AUTO-01.
export const MEDIA_CREW_PANEL_PATH = '/panel/datos/fotos-y-cuadrillas'

// Un Paso entra en el alcance si cambió (o cambió algo suyo) o si su próxima
// igualá o ensayo cae dentro del horizonte de citas próximas.
function stepInScope(cx, stepId, reasons) {
  if (cx.scope.has(stepId, reasons)) return true
  const next = cx.media.nextCallOfStep.get(stepId)
  return Boolean(next && cx.scope.has(next.id, ['direct', 'horizon']))
}

const PHOTO_KIND_TEXT = {
  none: 'Sin fotografía propia con derechos ni foto heredada de su imagen titular.',
  gallery: 'Tiene una foto con derechos en la galería, pero ninguna marcada como portada: la web no la muestra.',
  blocked: 'Su portada no tiene derechos de publicación suficientes, y tampoco hay foto heredada de su imagen titular: la web no muestra nada.',
}

// Tipos cuya ficha debe tener Fuente directa (CORE_TYPES de Datos → Salud).
const SOURCE_ENTITY_TYPES = new Set(['brotherhood', 'image', 'step', 'band', 'march', 'event'])

// Solo los contratos de Semana Santa se renuevan por temporadas; en Glorias y
// rosarios un «hasta 2026» suele significar «documentado en 2026».
function isPenitential(period) {
  return Boolean(canonicalSemanaSantaDay(period.outing_type)) || /penitencia/.test(normalizeName(period.outing_type))
}

const INACTIVE_EVENT_STATUS = new Set(['cancelled', 'postponed'])

function periodRange(period) {
  return {
    from: intOrNull(period.year_from) ?? yearOf(period.date_from),
    to: intOrNull(period.year_to) ?? yearOf(period.date_to),
  }
}

function periodLabel(cx, period) {
  const band = period.public_band_name || cx.name(period.band_entity_id, 'Banda sin nombre')
  const step = period.step_entity_id ? cx.name(period.step_entity_id, period.position || '') : (period.position || 'sin paso')
  return `${cx.name(period.brotherhood_entity_id, 'Hermandad')} · ${step} · ${band}`
}

function outingName(outing) {
  return outing.title || outing.outing_type || 'Salida'
}

function yearsIn(text) {
  return [...String(text || '').matchAll(/\b(1[5-9]\d{2}|20\d{2})\b/g)].map((match) => Number(match[1]))
}

export const certifierChecks = [
  {
    id: 'editorial.relation-source-integrity',
    category: 'sources',
    severity: 'warning',
    title: 'Fuentes específicas de relaciones incoherentes o duplicadas',
    fix: 'Revisar el destino, la visibilidad y las Fuentes equivalentes en Panel → Relaciones. No eliminar automáticamente.',
    run: relationSourceIssues,
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.missing-source',
    category: 'sources',
    severity: 'warning',
    reasons: ['direct'],
    title: 'Sin Fuente directa',
    fix: 'Vincular una Fuente directa (web o redes oficiales, cartel, prensa) en Panel → Fuentes. Las fuentes de una relación no documentan la ficha.',
    run(cx) {
      const issues = []
      let inspected = 0
      const linked = { entity: new Set(), outing: new Set(), period: new Set() }
      for (const link of cx.rows('source_links')) {
        if (link.entity_id && !String(link.scope || '').startsWith('relation:')) linked.entity.add(link.entity_id)
        if (link.outing_id) linked.outing.add(link.outing_id)
        if (link.music_accompaniment_period_id) linked.period.add(link.music_accompaniment_period_id)
      }
      for (const entity of cx.rows('entities')) {
        if (entity.status !== 'published' || !SOURCE_ENTITY_TYPES.has(entity.entity_type) || !cx.scope.has(entity.id, this.reasons)) continue
        inspected += 1
        if (linked.entity.has(entity.id)) continue
        issues.push({ entityType: entity.entity_type, entityId: entity.id, entityName: entity.name, reason: 'Publicada sin ninguna Fuente directa vinculada.', editorPath: `/panel/fuentes?entity=${entity.id}` })
      }
      for (const outing of cx.rows('outings')) {
        if (outing.status !== 'published' || !cx.scope.has(outing.id, this.reasons)) continue
        inspected += 1
        if (linked.outing.has(outing.id)) continue
        issues.push({
          entityType: 'outing', entityId: outing.id,
          entityName: `${cx.name(outing.brotherhood_entity_id, outing.organizer_name || '')} · ${outingName(outing)}`.replace(/^ · /, ''),
          reason: `Salida publicada (${outing.outing_date || 'sin fecha'}) sin fuente que acredite fecha, horario o recorrido.`,
          editorPath: outing.character === 'extraordinary' ? `/panel/extraordinarias/${outing.id}/fuentes` : undefined,
        })
      }
      for (const period of cx.rows('music_accompaniment_periods')) {
        if (period.status !== 'published' || !cx.scope.has(period.id, this.reasons)) continue
        inspected += 1
        if (linked.period.has(period.id)) continue
        issues.push({ entityType: 'music_period', entityId: period.id, entityName: periodLabel(cx, period), severity: 'incomplete', reason: 'Acompañamiento publicado sin fuente del contrato o de la participación.' })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.relations-incomplete',
    category: 'relations',
    severity: 'warning',
    reasons: ['direct'],
    title: 'Relaciones mínimas incompletas',
    fix: 'Completar las relaciones que faltan desde el editor (titulares, pasos, autoría u Hermandad organizadora). Si el dato no se conoce, documentarlo en la Fuente.',
    run(cx) {
      const current = (table) => cx.rows(table).filter(isCurrentRelation)
      const brotherhoodImages = current('brotherhood_images')
      const brotherhoodSteps = current('brotherhood_steps')
      const imageSteps = current('image_steps')
      const brotherhoodWithImage = new Set(brotherhoodImages.map((row) => row.brotherhood_entity_id))
      const stepWithBrotherhood = new Set(brotherhoodSteps.map((row) => row.step_entity_id))
      const stepWithImage = new Set(imageSteps.map((row) => row.step_entity_id))
      const imageWithContext = new Set(brotherhoodImages.map((row) => row.image_entity_id))
      for (const row of imageSteps) if (stepWithBrotherhood.has(row.step_entity_id)) imageWithContext.add(row.image_entity_id)
      const authored = new Set(cx.rows('march_authors').filter((row) => row.status !== 'archived').map((row) => row.march_entity_id))

      const issues = []
      let inspected = 0
      for (const entity of cx.rows('entities')) {
        if (entity.status !== 'published' || !cx.scope.has(entity.id, this.reasons)) continue
        const missing = []
        if (entity.entity_type === 'brotherhood' && !brotherhoodWithImage.has(entity.id)) missing.push('ninguna Imagen vinculada')
        if (entity.entity_type === 'image' && !imageWithContext.has(entity.id)) missing.push('sin Hermandad (ni directa ni a través de un Paso)')
        if (entity.entity_type === 'step') {
          if (!stepWithBrotherhood.has(entity.id)) missing.push('sin Hermandad vigente')
          if (!stepWithImage.has(entity.id)) missing.push('sin Imagen vinculada')
        }
        if (entity.entity_type === 'march' && !authored.has(entity.id)) missing.push('sin compositor ni adaptador')
        if (entity.entity_type === 'event') {
          const event = cx.lookup.events.get(entity.id)
          if (event?.event_category === 'crew_call' && !event.brotherhood_entity_id) missing.push('igualá sin Hermandad convocante')
        }
        if (!['brotherhood', 'image', 'step', 'march', 'event'].includes(entity.entity_type)) continue
        inspected += 1
        if (!missing.length) continue
        issues.push({ entityType: entity.entity_type, entityId: entity.id, entityName: entity.name, reason: `${missing.join('; ')}.` })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.name-collision',
    category: 'duplicates',
    severity: 'warning',
    reasons: ['direct'],
    title: 'Ficha nueva con el mismo nombre que otra existente',
    fix: 'Comparar ambas fichas. Si son la misma, fusionar conservando relaciones y fuentes (con redirección del slug retirado); si no, diferenciar el nombre público.',
    run(cx) {
      const municipalityOf = new Map([
        ...cx.rows('brotherhoods').map((row) => [row.entity_id, row.municipality_id]),
        ...cx.rows('bands').map((row) => [row.entity_id, row.municipality_id]),
      ])
      const authorsOf = new Map()
      for (const row of cx.rows('march_authors')) {
        if (row.status === 'archived') continue
        const set = authorsOf.get(row.march_entity_id) || new Set()
        set.add(row.agent_entity_id)
        authorsOf.set(row.march_entity_id, set)
      }
      const types = new Set(['brotherhood', 'band', 'march', 'agent'])
      const candidates = cx.rows('entities').filter((entity) => types.has(entity.entity_type) && entity.status !== 'archived')
      const groups = groupBy(candidates, (entity) => {
        const name = normalizeName(entity.name)
        return name ? `${entity.entity_type}|${name}` : null
      })
      const compatible = (a, b) => {
        if (a.entity_type === 'brotherhood' || a.entity_type === 'band') {
          const ma = municipalityOf.get(a.id)
          const mb = municipalityOf.get(b.id)
          return !ma || !mb || ma === mb
        }
        if (a.entity_type === 'march') {
          const aa = authorsOf.get(a.id)
          const ab = authorsOf.get(b.id)
          // Marchas homónimas de compositores distintos son obras distintas.
          return !aa?.size || !ab?.size || [...aa].some((id) => ab.has(id))
        }
        return true
      }
      const issues = []
      const seen = new Set()
      let inspected = 0
      for (const entity of candidates) {
        if (!cx.scope.has(entity.id, this.reasons)) continue
        inspected += 1
        const group = groups.get(`${entity.entity_type}|${normalizeName(entity.name)}`) || []
        const others = group.filter((other) => other.id !== entity.id && compatible(entity, other))
        if (!others.length) continue
        const key = [entity.id, ...others.map((other) => other.id)].sort().join('|')
        if (seen.has(key)) continue
        seen.add(key)
        issues.push({
          entityType: entity.entity_type, entityId: entity.id, entityName: entity.name,
          isPublic: entity.status === 'published',
          reason: `Mismo nombre que ${others.map((other) => `«${other.name}» (${other.slug || other.id}, ${other.status === 'published' ? 'publicada' : 'borrador'})`).join(', ')}.`,
          related: others.map((other) => other.id),
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.crew-call-duplicate',
    category: 'duplicates',
    severity: 'warning',
    reasons: ['direct', 'horizon'],
    title: 'Igualá o ensayo posiblemente duplicado',
    fix: 'Conservar una convocatoria con sus pasos, capataces y foto; archivar la otra (sin borrar) tras comprobar la fuente.',
    run(cx) {
      const stepsOf = groupBy(cx.rows('crew_event_steps').filter((row) => row.status !== 'archived'), (row) => row.event_entity_id)
      const calls = cx.rows('events').filter((event) => (
        event.event_category === 'crew_call'
        && event.brotherhood_entity_id && event.event_date
        && !INACTIVE_EVENT_STATUS.has(event.event_status)
        && cx.lookup.entities.get(event.entity_id)?.status !== 'archived'
      ))
      const groups = groupBy(calls, (event) => `${event.brotherhood_entity_id}|${event.event_date}|${normalizeName(event.event_type)}`)
      const issues = []
      let inspected = 0
      for (const group of groups.values()) {
        const inScope = group.filter((event) => cx.scope.has(event.entity_id, this.reasons))
        inspected += inScope.length
        if (group.length < 2 || !inScope.length) continue
        for (let i = 0; i < group.length; i += 1) {
          for (let j = i + 1; j < group.length; j += 1) {
            const a = group[i]
            const b = group[j]
            if (!cx.scope.has(a.entity_id, this.reasons) && !cx.scope.has(b.entity_id, this.reasons)) continue
            const sa = new Set((stepsOf.get(a.entity_id) || []).map((row) => row.step_entity_id))
            const sb = new Set((stepsOf.get(b.entity_id) || []).map((row) => row.step_entity_id))
            const shared = [...sa].filter((id) => sb.has(id))
            // Dos cuadrillas distintas el mismo día (Cristo y palio) son legítimas.
            if (sa.size && sb.size && !shared.length) continue
            const sameTime = a.start_time && a.start_time === b.start_time
            issues.push({
              entityType: 'event', entityId: a.entity_id, entityName: cx.name(a.entity_id),
              severity: shared.length && sameTime ? 'error' : 'warning',
              reason: `Mismo día (${a.event_date}), tipo y Hermandad que «${cx.name(b.entity_id)}»${shared.length ? `, con el mismo paso (${shared.map((id) => cx.name(id)).join(', ')})` : ', y al menos una no indica paso'}${sameTime ? ` y a la misma hora (${a.start_time})` : ''}.`,
              related: [b.entity_id, ...shared],
            })
          }
        }
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.step-without-reusable-photo',
    category: 'step-photos',
    severity: 'incomplete',
    reasons: ['direct', 'context'],
    title: 'Paso sin fotografía propia ni heredada',
    fix: 'Subir la foto del Paso desde su próxima igualá (Panel → Igualás → Foto → «Foto del paso»): una sola subida sirve para todas sus convocatorias, su ficha y el programa de mano. Solo con derechos (propia, autorizada, licencia abierta o dominio público).',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const entity of cx.rows('entities')) {
        if (entity.entity_type !== 'step' || entity.status !== 'published' || !stepInScope(cx, entity.id, this.reasons)) continue
        inspected += 1
        const photo = cx.media.stepPhoto(entity.id)
        // Foto heredada válida: la de su imagen titular, con derechos (lib/crew-event-photo.js).
        if (photo.kind === 'own' || photo.kind === 'titular') continue
        const next = cx.media.nextCallOfStep.get(entity.id)
        issues.push({
          entityType: 'step', entityId: entity.id, entityName: entity.name,
          severity: photo.kind === 'gallery' ? 'warning' : 'incomplete',
          reason: `${PHOTO_KIND_TEXT[photo.kind] || PHOTO_KIND_TEXT.none}${photo.kind === 'blocked' ? ` (derechos: ${photo.rights})` : ''}${next ? ` Próxima convocatoria: «${next.name}» (${next.date}).` : ''}`,
          actDate: next?.date || '',
          fix: photo.kind === 'gallery' ? 'Marcarla como portada a un toque en Datos → Fotos y cuadrillas.' : undefined,
          editorPath: photo.kind === 'gallery' ? `${MEDIA_CREW_PANEL_PATH}#fotos` : next ? `/panel/igualas-y-ensayos/${next.id}` : `/panel/multimedia?entity=${entity.id}`,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.brotherhood-without-crest',
    category: 'crests',
    severity: 'incomplete',
    reasons: ['direct', 'context'],
    title: 'Hermandad sin escudo',
    fix: 'Subir el escudo en la ficha de la Hermandad (Panel → Hermandad → Identidad). Se muestra en la Agenda, las igualás y el programa de mano.',
    run(cx) {
      const brotherhoods = new Map(cx.rows('brotherhoods').map((row) => [row.entity_id, row]))
      const issues = []
      let inspected = 0
      for (const entity of cx.rows('entities')) {
        if (entity.entity_type !== 'brotherhood' || entity.status !== 'published' || !cx.scope.has(entity.id, this.reasons)) continue
        const record = brotherhoods.get(entity.id)
        if (!record) continue
        inspected += 1
        if (!blank(record.crest_path)) continue
        const next = cx.nextActDate(entity.id)
        issues.push({
          entityType: 'brotherhood', entityId: entity.id, entityName: entity.name,
          reason: `Sin escudo documentado.${next ? ` Próxima cita en la web: ${next}.` : ''}`,
          actDate: next,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.crew-call-incomplete',
    category: 'crew-calls',
    severity: 'warning',
    reasons: ['direct', 'horizon'],
    title: 'Igualá o ensayo sin paso o sin capataz',
    fix: 'Vincular el Paso y el capataz (Personas) en la convocatoria. Si la Hermandad no lo publica, indicarlo en la nota pública.',
    run(cx) {
      const steps = groupBy(cx.rows('crew_event_steps').filter((row) => row.status === 'published'), (row) => row.event_entity_id)
      const agents = groupBy(cx.rows('crew_event_agents').filter((row) => row.status === 'published'), (row) => row.event_entity_id)
      const issues = []
      let inspected = 0
      for (const event of cx.rows('events')) {
        if (event.event_category !== 'crew_call' || INACTIVE_EVENT_STATUS.has(event.event_status)) continue
        const entity = cx.lookup.entities.get(event.entity_id)
        if (entity?.status !== 'published' || !cx.scope.has(event.entity_id, this.reasons)) continue
        inspected += 1
        const missing = []
        if (!steps.get(event.entity_id)?.length) missing.push('paso')
        if (!agents.get(event.entity_id)?.length) missing.push('capataz')
        if (!missing.length) continue
        // Propuesta automática (HC-MEDIA-AUTO-01): capataz vigente del Paso o Paso evidente.
        const plan = cx.media.callById.get(event.entity_id)
        const proposals = plan?.staff.proposals || []
        const extra = []
        let fix
        if (plan?.stepSuggestion) extra.push(`Paso propuesto: «${plan.stepSuggestion.stepName}» (${plan.stepSuggestion.reason}).`)
        if (proposals.length) {
          extra.push(`Capataz propuesto: ${proposals.map((item) => `${item.agentName} (${item.role}, «${item.stepName}»${item.since ? ` desde ${item.since}` : ''})`).join('; ')}.`)
          fix = 'Revisar la propuesta y asignarla a un toque en Datos → Fotos y cuadrillas (comprueba de nuevo el periodo vigente antes de guardar).'
        } else if (plan?.staff.notes.length && missing.includes('capataz')) {
          extra.push(plan.staff.notes.join(' '))
        }
        issues.push({
          entityType: 'event', entityId: event.entity_id, entityName: entity.name,
          reason: `${event.event_date || 'Sin fecha'} · ${cx.name(event.brotherhood_entity_id, 'Hermandad por confirmar')}: falta ${missing.join(' y ')}.${extra.length ? ` ${extra.join(' ')}` : ''}`,
          fix,
          editorPath: proposals.length ? `${MEDIA_CREW_PANEL_PATH}#capataces` : undefined,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.music-contract-expiring',
    category: 'music',
    severity: 'warning',
    reasons: ['direct', 'context'],
    title: 'Contrato de Semana Santa que vence esta temporada sin continuidad registrada',
    fix: 'Registrar la renovación o la nueva banda para la próxima temporada con su fuente; si no hay noticia, dejarlo como está y revisar antes de la Cuaresma.',
    run(cx) {
      const published = cx.rows('music_accompaniment_periods').filter((period) => period.status === 'published')
      const byPlace = groupBy(published, (period) => `${period.brotherhood_entity_id}|${period.step_entity_id || normalizeName(period.position)}|${normalizeName(period.outing_type)}`)
      const issues = []
      let inspected = 0
      for (const period of published) {
        const inScope = cx.scope.has(period.id, this.reasons) || cx.scope.has(period.brotherhood_entity_id, this.reasons) || cx.scope.has(period.band_entity_id, this.reasons)
        if (!period.is_current || !inScope || !isPenitential(period)) continue
        inspected += 1
        const { to } = periodRange(period)
        if (to !== cx.seasonYear) continue
        const next = cx.seasonYear + 1
        const continued = (byPlace.get(`${period.brotherhood_entity_id}|${period.step_entity_id || normalizeName(period.position)}|${normalizeName(period.outing_type)}`) || [])
          .some((other) => {
            if (other.id === period.id) return false
            const range = periodRange(other)
            return (range.from ?? -Infinity) <= next && (range.to ?? Infinity) >= next
          })
        if (continued) continue
        issues.push({
          entityType: 'music_period', entityId: period.id, entityName: periodLabel(cx, period),
          reason: `Vigente hasta ${to}; no hay ningún acompañamiento registrado para ${next} en esa posición. Música ${next} lo dará como pendiente.`,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.event-contradiction',
    category: 'event-contradictions',
    severity: 'error',
    reasons: ['direct', 'horizon'],
    title: 'Datos contradictorios en un acto',
    fix: 'Corregir la fecha, el estado o el horario según la fuente oficial.',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const event of cx.rows('events')) {
        const entity = cx.lookup.entities.get(event.entity_id)
        if (!entity || entity.status === 'archived' || !cx.scope.has(event.entity_id, this.reasons)) continue
        inspected += 1
        const problems = []
        let severity = 'error'
        if (event.event_status === 'held' && event.event_date && event.event_date > cx.today) problems.push(`figura como celebrado, pero su fecha (${event.event_date}) es futura`)
        // Un ensayo puede acabar pasada la medianoche: solo es contradicción si el fin es posterior a las 06:00.
        if (event.start_time && event.end_time && event.end_time < event.start_time && event.end_time > '06:00') problems.push(`termina (${event.end_time.slice(0, 5)}) antes de empezar (${event.start_time.slice(0, 5)})`)
        const textYears = yearsIn(event.event_date_text)
        const dateYear = yearOf(event.event_date)
        if (dateYear && textYears.length && !textYears.includes(dateYear)) {
          problems.push(`la fecha en texto («${event.event_date_text}») no corresponde al año ${dateYear}`)
          if (problems.length === 1) severity = 'warning'
        }
        if (!problems.length) continue
        issues.push({ entityType: 'event', entityId: event.entity_id, entityName: entity.name, severity, isPublic: entity.status === 'published', reason: `${problems.join('; ')}.` })
      }
      for (const outing of cx.rows('outings')) {
        if (outing.status !== 'published' || !cx.scope.has(outing.id, this.reasons)) continue
        inspected += 1
        const dateYear = yearOf(outing.outing_date)
        const titleYears = yearsIn(outing.title)
        // Solo si el título nombra un único año reciente y no es el de la fecha («Salida 2025» fechada en 2026).
        if (dateYear && titleYears.length === 1 && titleYears[0] >= 2000 && titleYears[0] !== dateYear) {
          issues.push({
            entityType: 'outing', entityId: outing.id, entityName: outingName(outing), severity: 'warning',
            reason: `El título indica ${titleYears[0]}, pero la salida está fechada el ${outing.outing_date}.`,
          })
        }
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.publication',
    category: 'publication',
    severity: 'error',
    reasons: ['direct', 'horizon'],
    title: 'Acto o ficha publicada que la web no puede presentar bien',
    fix: 'Completar el dato que falta o despublicar hasta tenerlo («subimos contenido que esté terminado»).',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const entity of cx.rows('entities')) {
        if (entity.status !== 'published' || !cx.scope.has(entity.id, this.reasons)) continue
        inspected += 1
        if (blank(entity.slug)) issues.push({ entityType: entity.entity_type, entityId: entity.id, entityName: entity.name, impact: 'broken', reason: 'Publicada sin slug: no tiene URL pública.' })
        if (entity.entity_type !== 'event') continue
        const event = cx.lookup.events.get(entity.id)
        if (!event) {
          issues.push({ entityType: 'event', entityId: entity.id, entityName: entity.name, impact: 'broken', reason: 'Acontecimiento publicado sin ficha de acto (fecha, lugar, tipo): la Agenda no puede mostrarlo.' })
          continue
        }
        if (!event.event_date && event.event_category === 'crew_call') issues.push({ entityType: 'event', entityId: entity.id, entityName: entity.name, reason: 'Igualá publicada sin fecha: el calendario no puede situarla.' })
        if (event.brotherhood_entity_id && !cx.isPublic(event.brotherhood_entity_id)) {
          issues.push({ entityType: 'event', entityId: entity.id, entityName: entity.name, severity: 'warning', reason: `Su Hermandad («${cx.name(event.brotherhood_entity_id, 'no publicada')}») no está publicada: la tarjeta sale sin escudo ni enlace.`, related: [event.brotherhood_entity_id] })
        }
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'editorial.crew-link-not-public',
    category: 'publication',
    severity: 'warning',
    reasons: ['direct', 'horizon'],
    requires: 'full',
    title: 'Igualá enlazada a un paso o capataz no publicado',
    fix: 'Publicar la ficha enlazada o retirar el vínculo: en la web la convocatoria aparece sin ese dato.',
    run(cx) {
      const issues = []
      let inspected = 0
      const links = [
        ...cx.rows('crew_event_steps').map((row) => ({ row, target: row.step_entity_id, label: 'paso' })),
        ...cx.rows('crew_event_agents').map((row) => ({ row, target: row.agent_entity_id, label: 'capataz' })),
      ]
      for (const { row, target, label } of links) {
        if (row.status !== 'published' || !cx.isPublic(row.event_entity_id) || !cx.scope.has(row.event_entity_id, this.reasons)) continue
        inspected += 1
        if (cx.isPublic(target)) continue
        issues.push({
          entityType: 'event', entityId: row.event_entity_id, entityName: cx.name(row.event_entity_id),
          reason: `El ${label} «${cx.name(target, 'sin ficha')}» no está publicado.`, related: [target],
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  // HC-MEDIA-AUTO-01 · fotos, escudos y cuadrillas
  // -------------------------------------------------------------------------
  {
    id: 'media.photo-reuse',
    category: 'step-photos',
    severity: 'warning',
    reasons: ['direct', 'context'],
    title: 'Fotografía ya subida que puede reutilizarse',
    fix: 'Aplicarlo a un toque en Datos → Fotos y cuadrillas: se vincula el mismo archivo, sin volver a subirlo.',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const item of [...cx.media.photoReuse, ...cx.media.relationHints]) {
        if (!stepInScope(cx, item.stepId, this.reasons) && !cx.scope.has(item.sourceEntityId, this.reasons)) continue
        inspected += 1
        issues.push({
          entityType: 'step', entityId: item.stepId, entityName: item.stepName,
          reason: item.text,
          actDate: item.nextCallDate || '',
          fix: item.kind === 'link-titular' ? 'Vincular la imagen al Paso en Panel → Pasos → Imágenes («Procesiona en»), tras confirmarlo en la fuente.' : undefined,
          editorPath: item.kind === 'link-titular' ? `/panel/pasos/${item.stepId}` : `${MEDIA_CREW_PANEL_PATH}#fotos`,
          related: [item.imageId || item.sourceEntityId].filter(Boolean),
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'media.duplicate-upload',
    category: 'duplicates',
    severity: 'warning',
    reasons: ['direct', 'context'],
    title: 'Fotografía subida varias veces para la misma ficha',
    fix: 'Conservar una sola subida (la de portada) y reutilizarla; las copias sin uso o repetidas en galería pueden retirarse desde Multimedia tras comprobar que son la misma foto.',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const group of cx.media.duplicateUploads) {
        if (!cx.scope.has(group.entityId, this.reasons) && !group.assetIds.some((id) => cx.scope.has(id, ['direct']))) continue
        inspected += 1
        issues.push({
          entityType: group.entityType, entityId: group.entityId, entityName: group.entityName,
          reason: group.text,
          isPublic: false,
          editorPath: group.entityId ? `/panel/multimedia?entity=${group.entityId}` : '/panel/multimedia',
          related: group.assetIds,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'media.quality',
    category: 'media-quality',
    severity: 'incomplete',
    reasons: ['direct', 'context'],
    title: 'Foto en uso con problemas de resolución, encuadre, fondo o crédito',
    fix: 'Ajustar el encuadre y el crédito en Multimedia o al cambiar la foto desde la igualá; si la resolución es baja, sustituirla por un original de más calidad.',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const item of cx.media.quality) {
        const inScope = cx.scope.has(item.entityId, this.reasons) || cx.scope.has(item.assetId, ['direct']) || (item.nextCallId && cx.scope.has(item.nextCallId, ['direct', 'horizon']))
        if (!inScope) continue
        inspected += 1
        issues.push({
          entityType: item.entityType, entityId: item.entityId, entityName: item.entityName,
          severity: item.problems.some((problem) => problem.severe) ? 'warning' : 'incomplete',
          reason: `Foto de portada: ${item.problems.map((problem) => problem.text).join('; ')}.`,
          actDate: item.nextCallDate || '',
          editorPath: item.nextCallId ? `/panel/igualas-y-ensayos/${item.nextCallId}` : `/panel/multimedia?entity=${item.entityId}`,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'media.crest-file',
    category: 'crests',
    severity: 'warning',
    reasons: ['direct', 'context'],
    title: 'Escudo repetido o con fondo opaco',
    fix: 'Subir el escudo propio de cada Hermandad, preferiblemente en PNG, WebP o SVG sin fondo (Panel → Hermandad → Identidad).',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const item of cx.media.crestIssues) {
        if (!cx.scope.has(item.brotherhoodId, this.reasons) && !item.others.some((id) => cx.scope.has(id, this.reasons))) continue
        inspected += 1
        issues.push({
          entityType: 'brotherhood', entityId: item.brotherhoodId, entityName: item.name,
          severity: item.kind === 'duplicate' ? 'error' : 'incomplete',
          reason: item.text,
          actDate: item.nextActDate,
          related: item.others,
        })
      }
      return { issues, inspected }
    },
  },
  // -------------------------------------------------------------------------
  {
    id: 'crew.step-relation',
    category: 'crew-calls',
    severity: 'warning',
    reasons: ['direct', 'horizon'],
    title: 'Convocatoria con un Paso que no es de su Hermandad',
    fix: 'Corregir el Paso de la convocatoria o la relación Hermandad ↔ Paso. Hasta entonces no se propone capataz.',
    run(cx) {
      const issues = []
      let inspected = 0
      for (const call of cx.media.calls) {
        if (!cx.scope.has(call.id, this.reasons) || !call.steps.length) continue
        inspected += 1
        if (!call.mismatchedSteps.length) continue
        issues.push({
          entityType: 'event', entityId: call.id, entityName: call.name, actDate: call.date,
          reason: `${call.mismatchedSteps.map((step) => `«${step.name}»`).join(', ')} no figura${call.mismatchedSteps.length === 1 ? '' : 'n'} como Paso vigente de ${call.brotherhoodName}.`,
          related: call.mismatchedSteps.map((step) => step.id),
        })
      }
      return { issues, inspected }
    },
  },
]

export const CERTIFIER_CHECK_IDS = certifierChecks.map((check) => check.id)
