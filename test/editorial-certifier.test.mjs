import assert from 'node:assert/strict'
import test from 'node:test'
import { runCertifier, certifierExitCode } from '../lib/integrity/certifier/index.js'
import { renderCertifierMarkdown } from '../lib/integrity/certifier/report.js'
import { buildEntityScope, buildWindowScope, resolveSince } from '../lib/integrity/certifier/scope.js'
import { classifyPriority, proximityOf } from '../lib/integrity/certifier/model.js'
import { CERTIFIER_TABLES } from '../lib/integrity/certifier/tables.js'
import { INTEGRITY_TABLES } from '../lib/integrity/snapshot.js'
import { runIntegrityChecks } from '../lib/integrity/index.js'
import { parseArgs } from '../scripts/editorial-certifier.mjs'

// Datos de ejemplo basados en casos reales de producción (07/12/2026).
const TODAY = '2026-12-07'
const SINCE = '2026-11-29T23:00:00.000Z'
const OLD = '2026-10-01T10:00:00Z'
const NEW = '2026-12-02T10:00:00Z'

const entity = (id, entity_type, name, extra = {}) => ({ id, entity_type, name, slug: id, status: 'published', created_at: OLD, updated_at: OLD, ...extra })
const rel = (id, fields, extra = {}) => ({ id, status: 'published', date_to: null, relation_type: 'titular', created_at: OLD, ...fields, ...extra })

function snapshot(parts = {}) {
  const base = Object.fromEntries(Object.keys(CERTIFIER_TABLES).map((table) => [table, []]))
  return { mode: 'full', preservedPaths: [], ...base, ...parts }
}

function run(parts, options = {}) {
  return runCertifier(snapshot(parts), { today: TODAY, generatedAt: 'fijo', scope: { kind: 'window', since: SINCE, horizonDays: 14 }, ...options })
}

const issuesOf = (result, check) => result.issues.filter((issue) => issue.check === check)

// ---------------------------------------------------------------------------
// Alcance
// ---------------------------------------------------------------------------

test('resolveSince: 24h, 7d e inicio del día en hora de Madrid (invierno y verano)', () => {
  const now = new Date('2026-12-07T11:00:00Z')
  assert.equal(resolveSince('24h', now), '2026-12-06T11:00:00.000Z')
  assert.equal(resolveSince('7d', now), '2026-11-30T11:00:00.000Z')
  assert.equal(resolveSince('2026-11-30', now), '2026-11-29T23:00:00.000Z')
  assert.equal(resolveSince('2026-07-01', now), '2026-06-30T22:00:00.000Z')
  assert.throws(() => resolveSince('ayer', now), /no válido/)
})

test('ventana: entra lo creado o modificado, no lo antiguo; una relación nueva da contexto a sus extremos', () => {
  const data = snapshot({
    entities: [entity('nuevo', 'step', 'Paso nuevo', { created_at: NEW, updated_at: NEW }), entity('viejo', 'step', 'Paso viejo'), entity('hdad', 'brotherhood', 'Hermandad')],
    brotherhood_steps: [rel('r1', { brotherhood_entity_id: 'hdad', step_entity_id: 'viejo' }, { created_at: NEW })],
  })
  const scope = buildWindowScope(data, { since: SINCE, today: TODAY, horizonDays: 0 })
  assert.ok(scope.has('nuevo', ['direct']))
  assert.ok(!scope.has('viejo', ['direct']))
  assert.ok(scope.has('viejo', ['context']))
  assert.ok(scope.has('hdad', ['context']))
  assert.deepEqual(scope.notesOf('nuevo'), ['alta'])
})

test('ventana: el horizonte incluye citas publicadas de los próximos días aunque no cambien', () => {
  const data = snapshot({
    entities: [entity('ig', 'event', 'Igualá')],
    events: [{ entity_id: 'ig', event_category: 'crew_call', event_date: '2026-12-12', created_at: OLD, updated_at: OLD }],
    outings: [{ id: 'lejana', status: 'published', outing_date: '2027-03-21', created_at: OLD, updated_at: OLD }],
  })
  const scope = buildWindowScope(data, { since: SINCE, today: TODAY, horizonDays: 14 })
  assert.ok(scope.has('ig', ['horizon']))
  assert.ok(!scope.has('lejana'))
})

test('entidad: por slug, con sus relaciones, actos y salidas', () => {
  const data = snapshot({
    entities: [entity('hdad', 'brotherhood', 'El Amparo', { slug: 'el-amparo' }), entity('img', 'image', 'Virgen del Amparo')],
    brotherhood_images: [rel('r1', { brotherhood_entity_id: 'hdad', image_entity_id: 'img' })],
    outings: [{ id: 'sal', brotherhood_entity_id: 'hdad', status: 'published' }],
  })
  const scope = buildEntityScope(data, { entity: 'el-amparo' })
  assert.ok(scope.has('hdad', ['direct']))
  assert.ok(scope.has('img', ['context']))
  assert.ok(scope.has('sal', ['direct']))
  assert.throws(() => buildEntityScope(data, { entity: 'no-existe' }), /No existe/)
})

// ---------------------------------------------------------------------------
// Prioridad
// ---------------------------------------------------------------------------

test('prioridad: gravedad, impacto público y proximidad', () => {
  const none = proximityOf('', TODAY)
  const soon = proximityOf('2026-12-10', TODAY)
  const past = proximityOf('2026-11-01', TODAY)
  assert.equal(classifyPriority({ severity: 'error', proximity: none }).priority, 'P1')
  assert.equal(classifyPriority({ severity: 'error', proximity: soon }).priority, 'P0')
  assert.equal(classifyPriority({ severity: 'error', impact: 'broken', proximity: none }).priority, 'P0')
  assert.equal(classifyPriority({ severity: 'error', proximity: past }).priority, 'P2')
  assert.equal(classifyPriority({ severity: 'warning', proximity: soon }).priority, 'P1')
  assert.equal(classifyPriority({ severity: 'warning', proximity: none }).priority, 'P2')
  assert.equal(classifyPriority({ severity: 'error', isPublic: false, proximity: none }).priority, 'P2')
  assert.equal(classifyPriority({ severity: 'incomplete', proximity: soon }).priority, 'P2')
})

// ---------------------------------------------------------------------------
// Comprobaciones editoriales
// ---------------------------------------------------------------------------

test('fuentes: una Fuente de relación no documenta la ficha; una directa sí', () => {
  const result = run({
    entities: [entity('a', 'image', 'Imagen A', { created_at: NEW }), entity('b', 'image', 'Imagen B', { created_at: NEW })],
    source_links: [{ id: 's1', entity_id: 'a', scope: 'relation:brotherhood_images' }, { id: 's2', entity_id: 'b', scope: 'entity' }],
  })
  assert.deepEqual(issuesOf(result, 'editorial.missing-source').map((issue) => issue.entityId), ['a'])
  assert.match(issuesOf(result, 'editorial.missing-source')[0].editorUrl, /\/panel\/fuentes\?entity=a$/)
})

test('relaciones: paso nuevo sin Hermandad ni Imagen; marcha sin autoría', () => {
  const result = run({
    entities: [entity('p', 'step', 'Paso', { created_at: NEW }), entity('m', 'march', 'Marcha', { created_at: NEW })],
  })
  const issues = issuesOf(result, 'editorial.relations-incomplete')
  assert.match(issues.find((issue) => issue.entityId === 'p').evidence, /sin Hermandad vigente; sin Imagen vinculada/)
  assert.match(issues.find((issue) => issue.entityId === 'm').evidence, /sin compositor/)
})

test('duplicados: banda nueva homónima en el mismo municipio sí; en otro municipio no', () => {
  const result = run({
    entities: [
      entity('b1', 'band', 'Banda de Música Santa Cecilia', { created_at: NEW }),
      entity('b2', 'band', 'Banda de música Santa Cecilia'),
      entity('b3', 'band', 'Banda de Música Santa Cecilia'),
    ],
    bands: [{ entity_id: 'b1', municipality_id: 'sev' }, { entity_id: 'b2', municipality_id: 'sev' }, { entity_id: 'b3', municipality_id: 'mar' }],
  })
  const issues = issuesOf(result, 'editorial.name-collision')
  assert.equal(issues.length, 1)
  assert.deepEqual(issues[0].related, ['b2'])
})

test('duplicados: dos igualás el mismo día con pasos distintos son legítimas; con el mismo paso, no', () => {
  const call = (id, extra = {}) => ({ entity_id: id, event_category: 'crew_call', event_type: 'Igualá', brotherhood_entity_id: 'h', event_date: '2027-01-25', start_time: '20:30:00', created_at: NEW, updated_at: NEW, ...extra })
  const parts = (steps) => ({
    entities: [entity('h', 'brotherhood', 'La Carretería'), entity('i1', 'event', 'Igualá del misterio'), entity('i2', 'event', 'Igualá de aspirantes')],
    events: [call('i1'), call('i2')],
    crew_event_steps: steps,
  })
  assert.equal(issuesOf(run(parts([
    { id: 'c1', event_entity_id: 'i1', step_entity_id: 'cristo', status: 'published' },
    { id: 'c2', event_entity_id: 'i2', step_entity_id: 'palio', status: 'published' },
  ])), 'editorial.crew-call-duplicate').length, 0)
  const same = issuesOf(run(parts([
    { id: 'c1', event_entity_id: 'i1', step_entity_id: 'cristo', status: 'published' },
    { id: 'c2', event_entity_id: 'i2', step_entity_id: 'cristo', status: 'published' },
  ])), 'editorial.crew-call-duplicate')
  assert.equal(same.length, 1)
  assert.equal(same[0].severity, 'error')
})

test('fotografía: derechos pendientes no son reutilizables; la foto de la Hermandad no cuenta como heredada', () => {
  const result = run({
    entities: [entity('p', 'step', 'Paso', { created_at: NEW }), entity('h', 'brotherhood', 'Hermandad')],
    brotherhood_steps: [rel('r', { brotherhood_entity_id: 'h', step_entity_id: 'p' })],
    entity_media: [{ id: 'm1', entity_id: 'p', media_asset_id: 'a1' }, { id: 'm2', entity_id: 'h', media_asset_id: 'a2' }],
    media_assets: [{ id: 'a1', media_type: 'image', rights_status: 'pending', storage_path: 'x' }, { id: 'a2', media_type: 'image', rights_status: 'owned', storage_path: 'y' }],
  })
  const [issue] = issuesOf(result, 'editorial.step-without-reusable-photo')
  assert.equal(issue.entityId, 'p')
  // Las igualás heredan del Paso y de su imagen titular, nunca de la portada de
  // la Hermandad (lib/crew-event-photo.js): si no hay ninguna, se usa el escudo.
  assert.match(issue.evidence, /Sin fotografía propia con derechos ni foto heredada/)
})

test('escudo: Hermandad con una salida nueva y sin escudo; con escudo no', () => {
  const result = run({
    entities: [entity('h1', 'brotherhood', 'Sin escudo'), entity('h2', 'brotherhood', 'Con escudo')],
    brotherhoods: [{ entity_id: 'h1', crest_path: null }, { entity_id: 'h2', crest_path: 'escudos/h2.png' }],
    outings: [
      { id: 's1', brotherhood_entity_id: 'h1', status: 'published', outing_date: '2027-03-21', created_at: NEW },
      { id: 's2', brotherhood_entity_id: 'h2', status: 'published', outing_date: '2027-03-21', created_at: NEW },
    ],
  })
  const issues = issuesOf(result, 'editorial.brotherhood-without-crest')
  assert.deepEqual(issues.map((issue) => issue.entityId), ['h1'])
  assert.equal(issues[0].actDate, '2027-03-21')
})

test('igualás: sin capataz a cuatro días es P1; a dos meses, P2; cancelada no cuenta', () => {
  const call = (id, date, extra = {}) => ({ entity_id: id, event_category: 'crew_call', event_date: date, brotherhood_entity_id: 'h', created_at: NEW, updated_at: NEW, ...extra })
  const result = run({
    entities: [entity('h', 'brotherhood', 'Montequinto'), entity('i1', 'event', 'Igualá cercana'), entity('i2', 'event', 'Igualá lejana'), entity('i3', 'event', 'Igualá cancelada')],
    events: [call('i1', '2026-12-11'), call('i2', '2027-02-10'), call('i3', '2026-12-11', { event_status: 'cancelled' })],
    crew_event_steps: ['i1', 'i2', 'i3'].map((id) => ({ id: `s-${id}`, event_entity_id: id, step_entity_id: 'p', status: 'published' })),
  })
  const issues = issuesOf(result, 'editorial.crew-call-incomplete')
  assert.deepEqual(issues.map((issue) => [issue.entityId, issue.priority]), [['i1', 'P1'], ['i2', 'P2']])
  assert.match(issues[0].evidence, /falta capataz/)
  assert.match(issues[0].editorUrl, /\/panel\/igualas-y-ensayos\/i1$/)
})

test('acompañamientos: contrato de Semana Santa que acaba esta temporada sin relevo; Glorias y renovaciones no', () => {
  const period = (id, extra) => ({ id, brotherhood_entity_id: 'h', band_entity_id: 'b', step_entity_id: 'p', outing_type: 'Martes Santo', position: 'Tras el paso', year_from: 2023, year_to: 2026, is_current: true, status: 'published', created_at: NEW, updated_at: NEW, ...extra })
  const expiring = issuesOf(run({ entities: [entity('h', 'brotherhood', 'H')], music_accompaniment_periods: [period('m1')] }), 'editorial.music-contract-expiring')
  assert.equal(expiring.length, 1)
  const renewed = run({ entities: [entity('h', 'brotherhood', 'H')], music_accompaniment_periods: [period('m1'), period('m2', { year_from: 2027, year_to: null, is_current: false })] })
  assert.equal(issuesOf(renewed, 'editorial.music-contract-expiring').length, 0)
  const glory = run({ entities: [entity('h', 'brotherhood', 'H')], music_accompaniment_periods: [period('m1', { outing_type: 'Procesión de Gloria' })] })
  assert.equal(issuesOf(glory, 'editorial.music-contract-expiring').length, 0)
})

test('contradicciones: celebrada con fecha futura sí; ensayo que acaba pasada la medianoche no', () => {
  const result = run({
    entities: [entity('e1', 'event', 'Concierto'), entity('e2', 'event', 'Ensayo')],
    events: [
      { entity_id: 'e1', event_category: 'concert', event_date: '2026-12-20', event_status: 'held', created_at: NEW, updated_at: NEW },
      { entity_id: 'e2', event_category: 'crew_call', event_date: '2026-12-20', start_time: '22:00:00', end_time: '00:30:00', created_at: NEW, updated_at: NEW },
    ],
  })
  assert.deepEqual(issuesOf(result, 'editorial.event-contradiction').map((issue) => issue.entityId), ['e1'])
})

test('publicación: acontecimiento publicado sin ficha de acto rompe la presentación', () => {
  const result = run({ entities: [entity('e', 'event', 'Acto huérfano', { created_at: NEW })] })
  const [issue] = issuesOf(result, 'editorial.publication')
  assert.match(issue.evidence, /sin ficha de acto/)
  assert.equal(issue.priority, 'P0')
})

test('lectura pública: lo que necesita borradores queda «no verificada», nunca aprobada', () => {
  const result = run({}, { mode: 'public' })
  const skipped = result.coverage.find((check) => check.id === 'editorial.crew-link-not-public')
  assert.equal(skipped.status, 'skipped')
  assert.match(renderCertifierMarkdown(result), /no cuentan como aprobadas/)
})

// ---------------------------------------------------------------------------
// Reutilización del control de integridad
// ---------------------------------------------------------------------------

test('integridad reutilizada: solo se conservan las incidencias del alcance', () => {
  const outing = (id, created_at) => ({ id, brotherhood_entity_id: null, organizer_name: '', status: 'published', outing_type: 'Rosario de la Aurora', outing_date: '2026-12-08', created_at, updated_at: created_at })
  const result = run({ outings: [outing('nueva', NEW), outing('antigua', OLD)] }, { scope: { kind: 'window', since: SINCE, horizonDays: 0 } })
  const kept = issuesOf(result, 'agenda.outing-without-organizer')
  assert.deepEqual(kept.map((issue) => issue.entityId), ['nueva'])
  assert.equal(kept[0].priority, 'P1')
  const coverage = result.coverage.find((check) => check.id === 'agenda.outing-without-organizer')
  assert.deepEqual([coverage.found, coverage.foundGlobal], [1, 2])
})

test('integridad: las extraordinarias de otras provincias andaluzas están en el ámbito (decisión 03/12/2026)', () => {
  const base = { status: 'published', municipality_id: 'malaga', outing_date: '2027-06-05' }
  const result = runIntegrityChecks({
    municipalities: [{ id: 'malaga', province: 'Málaga' }],
    outings: [{ id: 'extra', character: 'extraordinary', ...base }, { id: 'ordinaria', character: 'ordinary', ...base }],
  }, { today: TODAY, mode: 'full' })
  assert.deepEqual(result.issues.filter((issue) => issue.check === 'agenda.outing-out-of-scope').map((issue) => issue.entityId), ['ordinaria'])
})

test('las tablas del certificador contienen todas las del control de integridad', () => {
  for (const [table, columns] of Object.entries(INTEGRITY_TABLES)) {
    assert.ok(CERTIFIER_TABLES[table], table)
    for (const column of columns.split(',').map((item) => item.trim())) {
      if (table === 'brotherhoods' && column === 'entity_id') continue
      assert.ok(CERTIFIER_TABLES[table].includes(column), `${table}.${column}`)
    }
  }
})

// ---------------------------------------------------------------------------
// Informe y línea de órdenes
// ---------------------------------------------------------------------------

test('informe: secciones por prioridad, enlace al editor y cobertura', () => {
  const result = run({ entities: [entity('e', 'event', 'Acto huérfano', { created_at: NEW })] })
  const markdown = renderCertifierMarkdown(result)
  assert.match(markdown, /## P0 · Crítico \(1\)/)
  assert.match(markdown, /\[abrir en el Panel\]\(https:\/\/hilocofrade\.es\/panel\/acontecimientos\/e\)/)
  assert.match(markdown, /## Cobertura efectiva/)
  assert.equal(certifierExitCode(result, 'P0'), 1)
  assert.equal(certifierExitCode(result, 'never'), 0)
})

test('argumentos: valida combinaciones y valores', () => {
  assert.deepEqual(parseArgs(['--since=7d', '--horizon=3']).horizon, 3)
  assert.throws(() => parseArgs(['--since=7d', '--entity=x']), /no ambos/)
  assert.throws(() => parseArgs(['--fail-on=warning']), /no válido/)
  assert.throws(() => parseArgs(['--horizon=200']), /entre 0 y 90/)
  assert.throws(() => parseArgs(['--apply']), /desconocido/)
})

test('URL conservada rota: P0, enlaza al editor de la salida y a la URL pública', () => {
  const result = run({
    preservedPaths: ['/agenda-cofrade/rosarios/utrera-fatima-traslado-san-jose-2026'],
    entities: [entity('h', 'brotherhood', 'Fátima de Utrera')],
    outings: [{ id: 'o', brotherhood_entity_id: 'h', slug: 'utrera-fatima-traslado-san-jose-2026', outing_type: 'Traslado', status: 'published', outing_date: '2026-10-04', created_at: OLD, updated_at: OLD }],
  })
  const [issue] = issuesOf(result, 'agenda.preserved-url-unresolved')
  assert.equal(issue.priority, 'P0')
  assert.equal(issue.editorUrl, 'https://hilocofrade.es/panel/hermandades/h/salidas')
  assert.equal(issue.publicUrl, 'https://hilocofrade.es/agenda-cofrade/rosarios/utrera-fatima-traslado-san-jose-2026')
})

test('fuentes de relación: un enlace recién creado activa el alcance y detecta duplicidad FK/scope', () => {
  const result = run({
    entities: [entity('h','brotherhood','Hermandad'), entity('i','image','Titular')],
    brotherhood_images: [rel('r',{ brotherhood_entity_id:'h', image_entity_id:'i' })],
    sources: [{id:'s1',url:'https://example.org/x'}, {id:'s2',url:'https://example.org/x/'}],
    source_links: [
      {id:'l1',source_id:'s1',entity_id:'h',scope:'relation:brotherhood_image:r',created_at:OLD},
      {id:'l2',source_id:'s2',brotherhood_image_id:'r',scope:'relation',created_at:NEW},
    ],
  })
  const issues = issuesOf(result,'editorial.relation-source-integrity')
  assert.equal(issues.length,1)
  assert.equal(issues[0].entityId,'r')
  assert.match(issues[0].evidence,/duplicada/)
  assert.equal(result.coverage.find(c=>c.id==='editorial.relation-source-integrity').status,'ok')
})
