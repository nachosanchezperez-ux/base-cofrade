import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildMediaCrewPlan,
  hasSufficientAuthorization,
  isForemanRole,
  periodCoverage,
  photoQualityProblems,
  serializeMediaCrewPlan,
} from '../lib/integrity/certifier/media-crews.js'
import { runCertifier } from '../lib/integrity/certifier/index.js'
import { renderCertifierMarkdown } from '../lib/integrity/certifier/report.js'
import { CERTIFIER_TABLES } from '../lib/integrity/certifier/tables.js'

// HC-MEDIA-AUTO-01 · casos basados en los datos reales del 07/12/2026.
const TODAY = '2026-12-07'
const OLD = '2026-10-01T10:00:00Z'
const NEW = '2026-12-06T10:00:00Z'

const entity = (id, entity_type, name, extra = {}) => ({ id, entity_type, name, slug: id, status: 'published', created_at: OLD, updated_at: OLD, ...extra })
const current = (id, fields) => ({ id, status: 'published', date_to: null, relation_type: 'titular', created_at: OLD, ...fields })
const asset = (id, extra = {}) => ({ id, media_type: 'image', rights_status: 'authorized', storage_path: `${id}.jpg`, author_name: 'Autor', title: id, created_at: OLD, ...extra })
const cover = (id, entityId, assetId, extra = {}) => ({ id, entity_id: entityId, media_asset_id: assetId, relation_type: 'cover', is_cover: true, sort_order: 0, focus_x: 50, focus_y: 40, fit_mode: 'cover', ...extra })
const call = (id, date, extra = {}) => ({ entity_id: id, event_category: 'crew_call', event_type: 'iguala', event_date: date, brotherhood_entity_id: 'h', event_status: 'announced', created_at: OLD, updated_at: OLD, ...extra })
const callStep = (id, eventId, stepId, extra = {}) => ({ id, event_entity_id: eventId, step_entity_id: stepId, status: 'published', is_primary: true, sort_order: 0, created_at: OLD, ...extra })
const period = (id, stepId, agentId, extra = {}) => ({ id, step_entity_id: stepId, agent_entity_id: agentId, role_name: 'Capataz', is_current: true, status: 'published', date_from: null, date_to: null, year_from: 2019, year_to: null, created_at: OLD, ...extra })

function snapshot(parts = {}) {
  const base = Object.fromEntries(Object.keys(CERTIFIER_TABLES).map((table) => [table, []]))
  return { mode: 'full', preservedPaths: [], ...base, ...parts }
}

// Una Hermandad con un paso de palio, su titular y una igualá el 12/12.
function brotherhoodWithCall(parts = {}) {
  return snapshot({
    entities: [
      entity('h', 'brotherhood', 'Hermandad de la Piedad'),
      entity('p', 'step', 'Paso de palio de Nuestra Señora de la Piedad'),
      entity('v', 'image', 'Nuestra Señora de la Piedad'),
      entity('c', 'agent', 'Antonio Santiago'),
      entity('i1', 'event', 'Igualá del paso de palio de la Piedad'),
      ...(parts.extraEntities || []),
    ],
    brotherhoods: [{ entity_id: 'h', crest_path: 'https://x.supabase.co/escudos/piedad.png' }],
    brotherhood_steps: [current('bs', { brotherhood_entity_id: 'h', step_entity_id: 'p', relation_type: 'owns' })],
    brotherhood_images: [current('bi', { brotherhood_entity_id: 'h', image_entity_id: 'v' })],
    events: [call('i1', '2026-12-12'), ...(parts.extraEvents || [])],
    crew_event_steps: [callStep('cs1', 'i1', 'p'), ...(parts.extraCallSteps || [])],
    step_personnel_periods: [period('pp1', 'p', 'c')],
    ...parts.override,
  })
}

const plan = (snap) => buildMediaCrewPlan(snap, { today: TODAY })

// ---------------------------------------------------------------------------
test('autorización: propias y autorizadas valen; licencia abierta solo con procedencia completa', () => {
  assert.equal(hasSufficientAuthorization(asset('a')), true)
  assert.equal(hasSufficientAuthorization(asset('a', { rights_status: 'owned' })), true)
  assert.equal(hasSufficientAuthorization(asset('a', { rights_status: 'pending' })), false)
  assert.equal(hasSufficientAuthorization(asset('a', { rights_status: 'restricted' })), false)
  const open = {
    rights_status: 'licensed', license: 'CC BY-SA 4.0', author_name: 'A', rights_holder: 'A', source_name: 'Wikimedia Commons',
    source_url: 'https://commons.wikimedia.org/wiki/File:X.jpg', alt_text: 'Paso', permission_notes: 'Licencia verificada',
  }
  assert.equal(hasSufficientAuthorization(asset('a', open)), true)
  assert.equal(hasSufficientAuthorization(asset('a', { ...open, permission_notes: '' })), false)
  assert.equal(hasSufficientAuthorization(asset('a', { ...open, license: 'CC BY-NC 4.0' })), false)
  assert.equal(hasSufficientAuthorization(asset('a', { ...open, source_url: 'https://www.google.com/search?q=paso' })), false)
  // Lectura pública: sin las columnas de procedencia, la fila visible ya pasó la política de Supabase.
  assert.equal(hasSufficientAuthorization({ id: 'a', rights_status: 'licensed', media_type: 'image', storage_path: 'x' }), true)
})

// ---------------------------------------------------------------------------
test('foto del Paso: propia, heredada de la titular, en galería, bloqueada o ninguna', () => {
  const titular = current('is', { image_entity_id: 'v', step_entity_id: 'p', relation_type: 'titular' })
  const own = plan(brotherhoodWithCall({ override: { media_assets: [asset('a1')], entity_media: [cover('m1', 'p', 'a1')] } }))
  assert.equal(own.stepPhoto('p').kind, 'own')

  // Portada del Paso sin derechos, pero la titular tiene foto: la web hereda la de la titular.
  const inherited = plan(brotherhoodWithCall({ override: {
    image_steps: [titular],
    media_assets: [asset('a1', { rights_status: 'pending' }), asset('a2')],
    entity_media: [cover('m1', 'p', 'a1'), cover('m2', 'v', 'a2')],
  } }))
  assert.equal(inherited.stepPhoto('p').kind, 'titular')
  assert.equal(inherited.calls[0].photo.source, 'titular')

  // Una relación secundaria o proyectada no da foto heredada.
  const secondary = plan(brotherhoodWithCall({ override: {
    image_steps: [{ ...titular, relation_type: 'secondary' }],
    media_assets: [asset('a2')],
    entity_media: [cover('m2', 'v', 'a2')],
  } }))
  assert.equal(secondary.stepPhoto('p').kind, 'none')
  assert.equal(secondary.calls[0].photo.source, 'crest')

  const gallery = plan(brotherhoodWithCall({ override: { media_assets: [asset('a1')], entity_media: [cover('m1', 'p', 'a1', { is_cover: false })] } }))
  assert.equal(gallery.stepPhoto('p').kind, 'gallery')
  assert.equal(gallery.photoReuse[0].kind, 'gallery-to-cover')

  const blocked = plan(brotherhoodWithCall({ override: { media_assets: [asset('a1', { rights_status: 'restricted' })], entity_media: [cover('m1', 'p', 'a1')] } }))
  assert.equal(blocked.stepPhoto('p').kind, 'blocked')
  assert.equal(blocked.stepsPending[0].rights, 'restricted')
  // Nunca se propone reutilizar una foto sin autorización suficiente.
  assert.equal(blocked.photoReuse.length, 0)
})

// ---------------------------------------------------------------------------
test('capataz: se propone el capataz vigente único del Paso', () => {
  const result = plan(brotherhoodWithCall())
  assert.equal(result.calls[0].staff.status, 'proposed')
  assert.deepEqual(result.staffProposals.map((item) => [item.eventId, item.agentId, item.role, item.since]), [['i1', 'c', 'Capataz', '2019']])
  assert.match(result.staffProposals[0].evidence, /Capataz vigente de «Paso de palio.*» desde 2019 según su periodo publicado\./)
  // El texto libre del periodo se cita, pero no se confunde con el año de inicio.
  const noted = plan(brotherhoodWithCall({ override: { step_personnel_periods: [period('pp1', 'p', 'c', { year_from: null, date_from_text: 'Documentado en 2026; inicio exacto no establecido' })] } }))
  assert.equal(noted.staffProposals[0].since, '')
  assert.match(noted.staffProposals[0].evidence, /según su periodo publicado \(«Documentado en 2026; inicio exacto no establecido»\)\.$/)
})

test('capataz: nunca se asigna por inferencia ambigua', () => {
  // Dos capataces vigentes en el mismo Paso.
  const two = plan(brotherhoodWithCall({
    extraEntities: [entity('c2', 'agent', 'Otro capataz')],
    override: { step_personnel_periods: [period('pp1', 'p', 'c'), period('pp2', 'p', 'c2', { role_name: 'Capataz general' })] },
  }))
  assert.equal(two.calls[0].staff.status, 'ambiguous')
  assert.equal(two.staffProposals.length, 0)
  assert.match(two.calls[0].staff.notes[0], /varios capataces vigentes/)

  // Auxiliares y equipos no son el capataz.
  const auxiliary = plan(brotherhoodWithCall({ override: { step_personnel_periods: [period('pp1', 'p', 'c', { role_name: 'Auxiliar de capataz' }), period('pp2', 'p', 'c', { role_name: 'Equipo de capataces y auxiliares' })] } }))
  assert.equal(auxiliary.calls[0].staff.status, 'none')

  // Periodo no vigente, o terminado antes de la cita.
  assert.equal(plan(brotherhoodWithCall({ override: { step_personnel_periods: [period('pp1', 'p', 'c', { is_current: false })] } })).calls[0].staff.status, 'none')
  assert.equal(plan(brotherhoodWithCall({ override: { step_personnel_periods: [period('pp1', 'p', 'c', { date_to: '2026-11-30' })] } })).calls[0].staff.status, 'none')

  // «Hasta 2025» en una cita de 2026: dudoso, se pide confirmación.
  const doubtful = plan(brotherhoodWithCall({ override: { step_personnel_periods: [period('pp1', 'p', 'c', { year_to: 2025 })] } }))
  assert.equal(doubtful.calls[0].staff.status, 'doubtful')
  assert.equal(doubtful.staffProposals.length, 0)

  // Persona sin publicar: el vínculo publicado lo rechazaría la base de datos.
  const hidden = plan(brotherhoodWithCall({ override: { entities: [entity('h', 'brotherhood', 'H'), entity('p', 'step', 'Paso'), entity('c', 'agent', 'Capataz', { status: 'draft' }), entity('i1', 'event', 'Igualá')] } }))
  assert.equal(hidden.calls[0].staff.status, 'agent-not-public')
})

test('capataz: no se propone si ya hay capataz o si el Paso no es de la Hermandad', () => {
  const assigned = plan(brotherhoodWithCall({ override: { crew_event_agents: [{ id: 'ca', event_entity_id: 'i1', agent_entity_id: 'c', role_name: 'Capataz', status: 'published' }] } }))
  assert.equal(assigned.calls[0].staff.status, 'assigned')
  assert.equal(assigned.staffProposals.length, 0)

  const mismatch = plan(brotherhoodWithCall({ override: { brotherhood_steps: [current('bs', { brotherhood_entity_id: 'otra', step_entity_id: 'p' })] } }))
  assert.equal(mismatch.calls[0].staff.status, 'step-mismatch')
  assert.equal(mismatch.calls[0].mismatchedSteps[0].id, 'p')
})

test('convocatoria sin Paso: se identifica y se sugiere el Paso solo si es evidente', () => {
  const single = plan(brotherhoodWithCall({ override: { crew_event_steps: [] } }))
  assert.equal(single.calls[0].staff.status, 'no-step')
  assert.deepEqual(single.calls[0].stepSuggestion, { stepId: 'p', stepName: 'Paso de palio de Nuestra Señora de la Piedad', reason: 'único Paso vigente de la Hermandad' })

  // Dos Pasos: solo si el título nombra uno sin dudas.
  const twoSteps = {
    extraEntities: [entity('p2', 'step', 'Paso de misterio de la Piedad')],
    override: {
      crew_event_steps: [],
      brotherhood_steps: [current('bs', { brotherhood_entity_id: 'h', step_entity_id: 'p' }), current('bs2', { brotherhood_entity_id: 'h', step_entity_id: 'p2' })],
    },
  }
  assert.equal(plan(brotherhoodWithCall(twoSteps)).calls[0].stepSuggestion.stepId, 'p')
  const untitled = brotherhoodWithCall(twoSteps)
  untitled.entities.find((item) => item.id === 'i1').name = 'Igualá general de costaleros'
  assert.equal(plan(untitled).calls[0].stepSuggestion, null)
})

test('prioridad: las convocatorias más próximas primero; las pasadas y canceladas no cuentan', () => {
  const result = plan(brotherhoodWithCall({
    extraEntities: [entity('i0', 'event', 'Ensayo'), entity('i2', 'event', 'Igualá pasada'), entity('i3', 'event', 'Cancelada')],
    extraEvents: [call('i0', '2026-12-09', { event_type: 'ensayo' }), call('i2', '2026-12-01'), call('i3', '2026-12-10', { event_status: 'cancelled' })],
    extraCallSteps: [callStep('cs0', 'i0', 'p')],
  }))
  assert.deepEqual(result.calls.map((item) => item.id), ['i0', 'i1'])
  assert.deepEqual(result.staffProposals.map((item) => item.eventId), ['i0', 'i1'])
  assert.equal(result.calls[0].typeLabel, 'Ensayo')
  assert.equal(result.calls[0].daysToCall, 2)
})

// ---------------------------------------------------------------------------
test('una sola subida: la foto subida para una igualá se propone como portada del Paso; un cartel no', () => {
  const photo = plan(brotherhoodWithCall({ override: { media_assets: [asset('a1')], entity_media: [cover('m1', 'i1', 'a1')] } }))
  assert.equal(photo.calls[0].photo.source, 'event')
  assert.deepEqual(photo.photoReuse.map((item) => [item.kind, item.stepId, item.assetId, item.sourceLinkId]), [['event-photo-to-step', 'p', 'a1', 'm1']])

  const poster = plan(brotherhoodWithCall({ override: { media_assets: [asset('a1')], entity_media: [cover('m1', 'i1', 'a1', { fit_mode: 'contain' })] } }))
  assert.equal(poster.calls[0].photo.source, 'poster')
  assert.equal(poster.photoReuse.length, 0)
})

test('relación titular ↔ Paso: se sugiere solo si el nombre del Paso identifica una única titular con foto', () => {
  const result = plan(brotherhoodWithCall({ override: { media_assets: [asset('a2')], entity_media: [cover('m2', 'v', 'a2')] } }))
  assert.deepEqual(result.relationHints.map((item) => [item.stepId, item.imageId]), [['p', 'v']])
})

// ---------------------------------------------------------------------------
test('escudos: ausentes por cita más próxima, repetidos y con fondo opaco', () => {
  const result = plan(snapshot({
    entities: [entity('h1', 'brotherhood', 'Sin escudo lejana'), entity('h2', 'brotherhood', 'Sin escudo próxima'), entity('h3', 'brotherhood', 'A'), entity('h4', 'brotherhood', 'B'), entity('h5', 'brotherhood', 'C'), entity('h6', 'brotherhood', 'D'), entity('h7', 'brotherhood', 'E')],
    brotherhoods: [
      { entity_id: 'h1', crest_path: null },
      { entity_id: 'h2', crest_path: '' },
      { entity_id: 'h3', crest_path: 'https://x/escudos/la-paz.png' },
      { entity_id: 'h4', crest_path: 'https://x/escudos/la-paz.png' },
      { entity_id: 'h5', crest_path: '/hermandades/san-esteban/escudo.png' },
      { entity_id: 'h6', crest_path: '/hermandades/otra/escudo.png' },
      { entity_id: 'h7', crest_path: '/escudos/e.jpg' },
    ],
    outings: [{ id: 'o1', brotherhood_entity_id: 'h1', status: 'published', outing_date: '2027-03-21' }, { id: 'o2', brotherhood_entity_id: 'h2', status: 'published', outing_date: '2026-12-08' }],
  }))
  assert.deepEqual(result.crestsMissing.map((row) => row.brotherhoodId), ['h2', 'h1'])
  assert.deepEqual(result.crestIssues.filter((item) => item.kind === 'duplicate').map((item) => item.brotherhoodId).sort(), ['h3', 'h4'])
  assert.deepEqual(result.crestIssues.filter((item) => item.kind === 'background').map((item) => item.brotherhoodId), ['h7'])
})

test('subidas repetidas: mismo título en la carpeta de la misma ficha', () => {
  const folder = '2d1f1259-e92c-4094-97a2-ab98a9bb1a82'
  const result = plan(snapshot({
    entities: [entity(folder, 'image', 'Nuestro Padre Jesús de la Victoria')],
    media_assets: [1, 2, 3].map((n) => asset(`a${n}`, { title: 'Nuestro Padre Jesús de la Victoria', storage_path: `${folder}/0000000${n}-0000-0000-0000-000000000000.jpg` }))
      .concat(asset('otra', { title: 'Otra', storage_path: `${folder}/x.jpg` })),
    entity_media: [cover('m1', folder, 'a1'), cover('m2', folder, 'a2', { is_cover: false })],
  }))
  assert.equal(result.duplicateUploads.length, 1)
  assert.equal(result.duplicateUploads[0].entityId, folder)
  assert.match(result.duplicateUploads[0].text, /3 archivos .* 1 de portada, 1 en galería y 1 sin uso/)
  assert.equal(result.summary.unusedUploads, 2)
})

// ---------------------------------------------------------------------------
test('calidad: resolución, encuadre, fondo y crédito', () => {
  const link = cover('m', 'p', 'a', { focus_x: null, focus_y: null })
  const problems = photoQualityProblems(link, asset('a', { width_px: 800, height_px: 600, author_name: '' }), { role: 'step' })
  assert.deepEqual(problems.map((problem) => problem.key), ['resolution', 'framing', 'credit'])
  // Un cartel se ve entero y puede ser más pequeño.
  assert.deepEqual(photoQualityProblems(cover('m', 'i', 'a', { fit_mode: 'contain' }), asset('a', { width_px: 1000, height_px: 1400 }), { role: 'event' }), [])
  // Como foto de ficha, verlo entero deja bandas de fondo.
  assert.ok(photoQualityProblems(cover('m', 'p', 'a', { fit_mode: 'contain' }), asset('a', { width_px: 2000, height_px: 1400 }), { role: 'step' }).some((problem) => problem.key === 'background'))
  // Vertical sin encuadre vertical.
  assert.ok(photoQualityProblems(cover('m', 'p', 'a', { focus_y: 50 }), asset('a', { width_px: 1200, height_px: 1800 }), { role: 'step' }).some((problem) => /vertical/.test(problem.text)))
  // El crédito puede ser la propia Hermandad como fuente.
  assert.deepEqual(photoQualityProblems(cover('m', 'p', 'a'), asset('a', { author_name: '', source_name: 'Hermandad de la Piedad' }), { role: 'step' }), [])
})

test('roles y periodos', () => {
  assert.equal(isForemanRole('Capataz general'), true)
  assert.equal(isForemanRole('capataces'), true)
  assert.equal(isForemanRole('Auxiliar de capataz'), false)
  assert.equal(periodCoverage({ date_from: '2027-01-01' }, '2026-12-12'), 'outside')
  assert.equal(periodCoverage({ year_from: 2019 }, '2026-12-12'), 'covered')
  assert.equal(periodCoverage({ year_to: 2026 }, '2027-02-10'), 'doubtful')
})

// ---------------------------------------------------------------------------
test('certificador: la igualá sin capataz lleva la propuesta y el informe incluye el plan', () => {
  const snap = brotherhoodWithCall()
  snap.events[0].updated_at = NEW
  const result = runCertifier(snap, { today: TODAY, generatedAt: 'fijo', scope: { kind: 'window', since: '2026-12-05T23:00:00.000Z', horizonDays: 14 } })
  const [issue] = result.issues.filter((item) => item.check === 'editorial.crew-call-incomplete')
  assert.match(issue.evidence, /Capataz propuesto: Antonio Santiago \(Capataz, «Paso de palio de Nuestra Señora de la Piedad» desde 2019\)/)
  assert.equal(issue.editorUrl, 'https://hilocofrade.es/panel/datos/fotos-y-cuadrillas#capataces')
  assert.equal(issue.priority, 'P1')
  assert.equal(result.proposals.staffProposals.length, 1)
  assert.equal(typeof result.proposals.stepPhoto, 'undefined')
  assert.doesNotThrow(() => JSON.stringify(result))
  const markdown = renderCertifierMarkdown(result)
  assert.match(markdown, /## Fotos, escudos y cuadrillas · propuestas/)
  assert.match(markdown, /\| 2026-12-12 \| Igualá del paso de palio de la Piedad \| Paso de palio de Nuestra Señora de la Piedad \| Antonio Santiago \(Capataz\) \|/)
})

test('certificador: un Paso sin foto entra por su igualá próxima aunque no haya cambiado', () => {
  const result = runCertifier(brotherhoodWithCall(), { today: TODAY, generatedAt: 'fijo', scope: { kind: 'window', since: '2026-12-06T23:00:00.000Z', horizonDays: 14 } })
  const [issue] = result.issues.filter((item) => item.check === 'editorial.step-without-reusable-photo')
  assert.equal(issue.entityId, 'p')
  assert.equal(issue.actDate, '2026-12-12')
  assert.equal(issue.editorUrl, 'https://hilocofrade.es/panel/igualas-y-ensayos/i1')
  // Una foto nueva entra en el alcance y pone en revisión la ficha que la usa.
  const withPhoto = brotherhoodWithCall({ override: { media_assets: [asset('a1', { width_px: 640, height_px: 480, created_at: NEW, updated_at: NEW })], entity_media: [cover('m1', 'p', 'a1')] } })
  const later = runCertifier(withPhoto, { today: TODAY, generatedAt: 'fijo', scope: { kind: 'window', since: '2026-12-05T23:00:00.000Z', horizonDays: 0 } })
  assert.equal(later.issues.filter((item) => item.check === 'editorial.step-without-reusable-photo').length, 0)
  const quality = later.issues.find((item) => item.check === 'media.quality')
  assert.match(quality.evidence, /resolución baja \(640×480/)
  // 640 px es borrosa ya en el móvil: requiere revisión (960 px solo sería mejorable).
  assert.equal(quality.severity, 'warning')
  assert.equal(later.scope.directByType.media, 1)
})

test('serialización: el plan del Panel no lleva funciones', () => {
  const serial = serializeMediaCrewPlan(plan(brotherhoodWithCall()))
  assert.equal(Object.values(serial).some((value) => typeof value === 'function'), false)
})
