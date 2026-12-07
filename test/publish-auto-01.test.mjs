// HC-PUBLISH-AUTO-01 · Publicación conectada: matriz, plan de invalidación,
// conexiones nuevas (Paso ← igualá, Imagen ← culto) y comprobación de
// propagación del certificador.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  DETAIL_TAGS, tagProfile, CONNECTED, KIND_IDS, KINDS, MATRIX, MISSING, NOT_APPLICABLE, PARTIAL, SECTION_IDS, SECTIONS,
  kindsForRecords, kindsForTables, maxStaleness, renderPropagationMatrixMarkdown, revalidationPlan, sectionsOf,
} from '../lib/publication/propagation-matrix.js'
import { nextCrewEventForStep, nextCultForImage, shortDateLabel } from '../lib/publication/connections.js'
import { runCertifier } from '../lib/integrity/certifier/index.js'
import { PROPAGATION_WIRING, auditPropagationWiring } from '../lib/integrity/certifier/propagation.js'
import { renderCertifierMarkdown } from '../lib/integrity/certifier/report.js'
import { CERTIFIER_TABLES } from '../lib/integrity/certifier/tables.js'
import { CATEGORIES } from '../lib/integrity/certifier/model.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => {
  try { return readFileSync(path.join(ROOT, file), 'utf8') } catch { return null }
}

// ---------------------------------------------------------------------------
// Matriz
// ---------------------------------------------------------------------------

test('matriz: 10 tipos × 12 secciones, sin celdas vacías ni estados desconocidos', () => {
  assert.equal(KIND_IDS.length, 10)
  assert.equal(SECTION_IDS.length, 12)
  const statuses = new Set([CONNECTED, PARTIAL, MISSING, NOT_APPLICABLE])
  for (const kind of KIND_IDS) {
    for (const section of SECTION_IDS) {
      const item = MATRIX[kind][section]
      assert.ok(item, `${kind} × ${section} sin definir`)
      assert.ok(statuses.has(item.status), `${kind} × ${section}: estado ${item.status}`)
      if (item.status !== NOT_APPLICABLE) assert.ok(item.via && item.via !== '—', `${kind} × ${section}: falta la lectura`)
    }
  }
})

test('matriz: tras HC-PUBLISH-AUTO-01 no queda ninguna conexión «falta»', () => {
  const missing = KIND_IDS.flatMap((kind) => SECTION_IDS.filter((section) => MATRIX[kind][section].status === MISSING).map((section) => `${kind} × ${section}`))
  assert.deepEqual(missing, [])
})

test('matriz: las conexiones nuevas existen en el código (Paso ← igualá, Imagen ← culto)', () => {
  const stepFacts = read('components/StepCrewFacts.js')
  assert.match(stepFacts, /nextCrewEventForStep\(await getCrewEventDirectory\(\)/)
  assert.match(read('components/ImageNextCult.js'), /nextCultForImage\(devotions, imageId/)
  assert.match(read('app/imagenes/[slug]/page.js'), /<ImageNextCult imageId=\{imagen\.id\} \/>/)
  assert.equal(MATRIX.iguala.paso.status, CONNECTED)
  assert.equal(MATRIX.culto.imagen.status, CONNECTED)
})

test('matriz: cada etiqueta de sección corresponde a una caché real del código', () => {
  const sources = ['lib', 'app', 'components'].flatMap(function walk(dir) {
    const { readdirSync, statSync } = require('node:fs')
    return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
      const rel = path.join(dir, name)
      if (statSync(path.join(ROOT, rel)).isDirectory()) return name === 'node_modules' ? [] : walk(rel)
      return /\.(js|mjs)$/.test(name) ? [read(rel)] : []
    })
  }).join('\n')
  const tags = new Set([...SECTION_IDS.flatMap((id) => SECTIONS[id].tags), ...KIND_IDS.flatMap((kind) => KINDS[kind].dataTags)])
  for (const tag of tags) assert.ok(sources.includes(`'${tag}'`), `Etiqueta sin caché en el código: ${tag}`)
})

// `require` en ESM para la prueba anterior.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)

test('matriz: las rutas que se invalidan existen en app/', () => {
  // «layout» invalida todo lo que cuelga de la carpeta (p. ej. /calendario/...).
  for (const [route, type] of SECTION_IDS.flatMap((id) => SECTIONS[id].paths)) {
    const dir = path.join(ROOT, 'app', route)
    const ok = type === 'layout' ? existsSync(dir) : existsSync(path.join(dir, 'page.js'))
    assert.ok(ok, `Ruta inexistente: ${route} (${type})`)
  }
})

test('revalidationPlan: una igualá invalida portada, Igualás, Hermandad, Paso y guías; nada de Música', () => {
  const plan = revalidationPlan(['iguala'])
  assert.deepEqual(plan.kinds, ['iguala'])
  for (const tag of ['home-public', 'public-crew-events', 'public-brotherhood-detail', 'public-step-detail', 'public-agenda']) assert.ok(plan.tags.includes(tag), tag)
  assert.ok(!plan.tags.includes('public-music-changes-2027'))
  assert.ok(plan.paths.some((item) => item.path === '/igualas-y-ensayos' && item.type === 'layout'))
  assert.deepEqual(revalidationPlan(['inventado']).tags, [])
})

test('revalidationPlan: sin patrones dinámicos; fichas en segundo plano y listados al instante', () => {
  const plan = revalidationPlan(KIND_IDS)
  assert.ok(plan.paths.every((item) => !item.path.includes('[')), 'Un patrón dinámico caducaría todas sus páginas')
  assert.equal(tagProfile('public-brotherhood-detail'), 'max')
  assert.equal(tagProfile('home-public'), 'expire')
  assert.equal(tagProfile('public-crew-events'), 'expire')
  for (const tag of DETAIL_TAGS) assert.match(tag, /detail|presence/)
})

test('revalidationPlan: un cambio musical llega a Música 2027, Programa, Banda, Hermandad y Paso', () => {
  const plan = revalidationPlan(['cambio_musical'])
  for (const tag of ['public-music-changes-2027', 'public-holy-week-programme', 'public-band-detail', 'public-brotherhood-detail', 'public-step-detail', 'home-public']) assert.ok(plan.tags.includes(tag), tag)
})

test('kindsForRecords: distingue igualás de conciertos y procesiones de extraordinarias', () => {
  assert.deepEqual(kindsForRecords([{ table: 'events', data: { event_category: 'crew_call' } }]), ['iguala'])
  assert.deepEqual(kindsForRecords([{ table: 'events', data: { event_category: 'concert' } }]), ['concierto'])
  assert.deepEqual(kindsForRecords([{ table: 'outings', data: { character: 'extraordinary' } }]), ['extraordinaria'])
  assert.deepEqual(kindsForRecords([{ table: 'outings', data: { character: 'ordinary' } }]), ['procesion'])
  assert.ok(kindsForRecords([{ table: 'music_accompaniment_periods', data: {} }]).includes('cambio_musical'))
  assert.ok(kindsForTables(['step_personnel_periods']).includes('cambio_capataz'))
  assert.deepEqual(kindsForRecords([{ table: 'tabla_desconocida', data: {} }]), [])
})

test('maxStaleness: sin invalidar por etiqueta, una ficha de Paso podía tardar hasta 6 h; ahora 0', () => {
  const before = maxStaleness('iguala', ['public-crew-events'])
  assert.equal(before.paso, 21600)
  assert.equal(before.portada, 300)
  const after = maxStaleness('iguala', revalidationPlan(['iguala']).tags)
  assert.ok(Object.values(after).every((seconds) => seconds === 0))
})

test('la matriz se documenta en Markdown con las 10 filas', () => {
  const markdown = renderPropagationMatrixMarkdown()
  for (const kind of KIND_IDS) assert.ok(markdown.includes(`| ${KINDS[kind].label} |`))
})

// ---------------------------------------------------------------------------
// Conexiones nuevas
// ---------------------------------------------------------------------------

const crew = (id, date, extra = {}) => ({
  id, date, startTime: '21:00', eventTypeLabel: 'Igualá', detailHref: `/igualas-y-ensayos/${id}`,
  isUpcoming: date >= '2026-12-07', isCancelled: false, eventStatus: 'announced', steps: [{ id: 'paso-1' }], ...extra,
})

test('nextCrewEventForStep: la más próxima del Paso, sin pasadas ni suspendidas, con el recuento del resto', () => {
  const events = [
    crew('pasada', '2026-12-01', { isUpcoming: false }),
    crew('suspendida', '2026-12-08', { eventStatus: 'suspended', isCancelled: true }),
    crew('segunda', '2026-12-20'),
    crew('primera', '2026-12-10'),
    crew('otro-paso', '2026-12-09', { steps: [{ id: 'paso-2' }] }),
  ]
  const next = nextCrewEventForStep(events, 'paso-1', '2026-12-07')
  assert.equal(next.id, 'primera')
  assert.equal(next.href, '/igualas-y-ensayos/primera')
  assert.equal(next.more, 1)
  assert.equal(nextCrewEventForStep(events, 'sin-convocatorias', '2026-12-07'), null)
})

const cult = (id, date, extra = {}) => ({ id, title: 'Besamanos', devotionType: 'Besamanos', date, endDate: '', imageEntityId: 'imagen-1', detailHref: `/agenda-cofrade#${id}`, isPast: false, isCancelled: false, ...extra })

test('nextCultForImage: el próximo culto de la Imagen; uno de varios días en curso cuenta como actual', () => {
  const devotions = [
    cult('pasado', '2026-11-20', { isPast: true }),
    cult('cancelado', '2026-12-09', { isCancelled: true }),
    cult('triduo', '2026-12-05', { endDate: '2026-12-08', devotionType: 'Triduo' }),
    cult('besamanos', '2026-12-13'),
    cult('ajeno', '2026-12-08', { imageEntityId: 'imagen-2' }),
  ]
  const next = nextCultForImage(devotions, 'imagen-1', '2026-12-07')
  assert.equal(next.id, 'triduo')
  assert.equal(next.ongoing, true)
  assert.equal(next.more, 1)
  assert.equal(nextCultForImage(devotions, 'sin-cultos', '2026-12-07'), null)
})

test('shortDateLabel: fecha corta en español', () => {
  assert.match(shortDateLabel('2026-12-13'), /13/)
  assert.match(shortDateLabel('2026-12-13'), /dic/i)
  assert.equal(shortDateLabel(''), '')
})

// ---------------------------------------------------------------------------
// Invalidación de caché en los editores
// ---------------------------------------------------------------------------

test('auditoría de invalidación: todos los editores llaman a revalidatePublication con su tipo', () => {
  const audit = auditPropagationWiring(read)
  assert.deepEqual(audit.missing.map((item) => `${item.kind} → ${item.file}`), [])
  // Los diez tipos tienen al menos un editor conectado.
  for (const kind of KIND_IDS) {
    assert.ok(PROPAGATION_WIRING.some((item) => item.kind === kind), `Sin editor conectado: ${kind}`)
  }
})

test('auditoría de invalidación: detecta un editor desconectado', () => {
  const audit = auditPropagationWiring((file) => (file.includes('conciertos') ? 'revalidatePath("/panel")' : read(file)))
  assert.deepEqual(audit.missing.map((item) => item.kind), ['concierto'])
})

test('los helpers de refresco del Panel invalidan la publicación al final', () => {
  const helpers = [
    ['app/panel/(protected)/hermandades/[id]/actions.js', /async function refreshBrotherhood[\s\S]*?revalidatePublication\(kinds\)/],
    ['app/panel/(protected)/pasos/[id]/actions.js', /function refreshStep[\s\S]*?revalidatePublication\(kinds\)/],
    ['app/panel/(protected)/bandas/[id]/actions.js', /function refreshBand[\s\S]*?revalidatePublication\(kinds\)/],
    ['app/panel/(protected)/datos/importar/actions.js', /revalidatePublicationForRecords\(queue\.map/],
  ]
  for (const [file, pattern] of helpers) assert.match(read(file), pattern, file)
})

// ---------------------------------------------------------------------------
// Certificador · propagación
// ---------------------------------------------------------------------------

const TODAY = '2026-12-07'
const SINCE = '2026-11-29T23:00:00.000Z'
const OLD = '2026-10-01T10:00:00Z'
const NEW = '2026-12-02T10:00:00Z'
const entity = (id, entity_type, name, extra = {}) => ({ id, entity_type, name, slug: id, status: 'published', created_at: OLD, updated_at: OLD, ...extra })
const event = (entity_id, fields) => ({ entity_id, event_type: '', event_date_text: '', start_time: null, end_time: null, event_status: 'scheduled', brotherhood_entity_id: null, municipality_id: null, place_id: null, created_at: NEW, updated_at: NEW, ...fields })

function run(parts, options = {}) {
  const base = Object.fromEntries(Object.keys(CERTIFIER_TABLES).map((table) => [table, []]))
  return runCertifier({ mode: 'full', preservedPaths: [], ...base, ...parts }, { today: TODAY, generatedAt: 'fijo', scope: { kind: 'window', since: SINCE, horizonDays: 14 }, ...options })
}
const issuesOf = (result, check) => result.issues.filter((issue) => issue.check === check)

test('certificador: la familia «propagación» y concert_event_bands forman parte de la instantánea', () => {
  assert.ok(CATEGORIES.propagation)
  assert.match(CERTIFIER_TABLES.concert_event_bands, /band_entity_id/)
  assert.match(CERTIFIER_TABLES.events, /place_id/)
})

test('publish.invisible: igualá fuera de Sevilla o sin localidad y concierto sin Banda publicada', () => {
  const result = run({
    entities: [
      entity('hdad-cadiz', 'brotherhood', 'Hermandad de Cádiz'), entity('hdad-sevilla', 'brotherhood', 'Hermandad de Sevilla'),
      entity('ig-cadiz', 'event', 'Igualá en Cádiz', { created_at: NEW }), entity('ig-sin', 'event', 'Igualá sin localidad', { created_at: NEW }),
      entity('ig-ok', 'event', 'Igualá en Sevilla', { created_at: NEW }), entity('conc', 'event', 'Concierto sin banda', { created_at: NEW }),
      entity('banda-borrador', 'band', 'Banda en borrador', { status: 'draft' }),
    ],
    municipalities: [{ id: 'cadiz', province: 'Cádiz' }, { id: 'sevilla', province: 'Sevilla' }],
    brotherhoods: [{ entity_id: 'hdad-cadiz', municipality_id: 'cadiz' }, { entity_id: 'hdad-sevilla', municipality_id: 'sevilla' }],
    events: [
      event('ig-cadiz', { event_category: 'crew_call', event_date: '2026-12-12', brotherhood_entity_id: 'hdad-cadiz' }),
      event('ig-sin', { event_category: 'crew_call', event_date: '2026-12-12' }),
      event('ig-ok', { event_category: 'crew_call', event_date: '2026-12-12', brotherhood_entity_id: 'hdad-sevilla' }),
      event('conc', { event_category: 'concert', event_date: '2026-12-14', municipality_id: 'sevilla' }),
    ],
    concert_event_bands: [{ id: 'cb1', event_entity_id: 'conc', band_entity_id: 'banda-borrador', is_primary: true, status: 'published', created_at: NEW }],
  })
  const found = issuesOf(result, 'publish.invisible')
  assert.deepEqual(found.map((issue) => issue.entityId).sort(), ['conc', 'ig-cadiz', 'ig-sin'])
  assert.match(found.find((issue) => issue.entityId === 'ig-cadiz').evidence, /provincia de Cádiz/)
  assert.match(found.find((issue) => issue.entityId === 'conc').evidence, /ninguna Banda publicada/)
  assert.match(found.find((issue) => issue.entityId === 'ig-sin').evidence, /Portada.*Igualás/)
})

test('publish.capataz-propagation: el Paso cambió de capataz y la próxima igualá sigue con el anterior', () => {
  const result = run({
    entities: [
      entity('paso', 'step', 'Paso de Cristo'), entity('nuevo', 'agent', 'Capataz nuevo'), entity('antiguo', 'agent', 'Capataz antiguo'),
      entity('ig', 'event', 'Igualá del Cristo'), entity('ig-ok', 'event', 'Ensayo del Cristo'),
    ],
    events: [
      event('ig', { event_category: 'crew_call', event_date: '2026-12-12', created_at: OLD, updated_at: OLD }),
      event('ig-ok', { event_category: 'crew_call', event_date: '2026-12-19', created_at: OLD, updated_at: OLD }),
    ],
    crew_event_steps: [
      { id: 's1', event_entity_id: 'ig', step_entity_id: 'paso', status: 'published', created_at: OLD },
      { id: 's2', event_entity_id: 'ig-ok', step_entity_id: 'paso', status: 'published', created_at: OLD },
    ],
    crew_event_agents: [
      { id: 'a1', event_entity_id: 'ig', agent_entity_id: 'antiguo', role_name: 'Capataz', status: 'published', created_at: OLD },
      { id: 'a2', event_entity_id: 'ig-ok', agent_entity_id: 'nuevo', role_name: 'Capataz', status: 'published', created_at: OLD },
    ],
    step_personnel_periods: [
      { id: 'p-nuevo', step_entity_id: 'paso', agent_entity_id: 'nuevo', role_name: 'Capataz', is_current: true, status: 'published', created_at: NEW, updated_at: NEW },
    ],
  })
  const found = issuesOf(result, 'publish.capataz-propagation')
  assert.deepEqual(found.map((issue) => issue.entityId), ['ig'])
  assert.match(found[0].evidence, /Capataz antiguo.*Capataz nuevo/)
})

test('publish.concert-duplicate: mismo día, hora y Banda en dos fichas', () => {
  const result = run({
    entities: [entity('banda', 'band', 'Banda'), entity('c1', 'event', 'Concierto de Navidad', { created_at: NEW }), entity('c2', 'event', 'Concierto navideño'), entity('c3', 'event', 'Otro concierto')],
    events: [
      event('c1', { event_category: 'concert', event_date: '2026-12-20', start_time: '20:30:00' }),
      event('c2', { event_category: 'concert', event_date: '2026-12-20', start_time: '20:30', created_at: OLD, updated_at: OLD }),
      event('c3', { event_category: 'concert', event_date: '2026-12-20', start_time: '12:00', created_at: OLD, updated_at: OLD }),
    ],
    concert_event_bands: ['c1', 'c2', 'c3'].map((id) => ({ id: `b-${id}`, event_entity_id: id, band_entity_id: 'banda', is_primary: true, status: 'published', created_at: OLD })),
  })
  const found = issuesOf(result, 'publish.concert-duplicate')
  assert.equal(found.length, 1)
  assert.match(found[0].evidence, /Concierto navideño/)
})

test('certificador: cobertura de invalidación y resumen de propagación en el informe', () => {
  const wiring = auditPropagationWiring(read)
  const result = run({ entities: [] }, { propagationWiring: wiring })
  const coverage = result.coverage.find((item) => item.id === 'publish.cache-invalidation')
  assert.equal(coverage.status, 'ok')
  assert.equal(coverage.found, 0)
  assert.equal(result.propagation.summary.length, 10)
  const markdown = renderCertifierMarkdown(result)
  assert.match(markdown, /## Propagación a las secciones públicas/)
  assert.match(markdown, /todos los editores invalidan/)
  const skipped = run({ entities: [] })
  assert.equal(skipped.coverage.find((item) => item.id === 'publish.cache-invalidation').status, 'skipped')
})

// ---------------------------------------------------------------------------
// Piloto
// ---------------------------------------------------------------------------

test('piloto: 10 incorporaciones reales de 7 tipos, todas con secciones de la matriz', async () => {
  const fixture = JSON.parse(read('scripts/publish-pilot/pilot-2026-12-07.json'))
  assert.equal(fixture.records.length, 10)
  assert.ok(new Set(fixture.records.map((record) => record.kind)).size >= 6)
  for (const record of fixture.records) {
    assert.ok(KINDS[record.kind], record.kind)
    for (const check of record.checks) assert.ok(sectionsOf(record.kind).includes(check.section), `${record.kind} → ${check.section} no está en la matriz`)
  }
  for (const [kind, sections] of Object.entries(fixture.before)) {
    if (kind === '_') continue
    for (const section of sections) assert.ok(SECTIONS[section], `${kind}: sección ${section}`)
  }
})

test('piloto: evaluación de cada aparición y retraso antes/después', async () => {
  const { evaluateCheck, stalenessReport, renderPilotMarkdown } = await import('../scripts/publish-pilot/run.mjs')
  const page = { status: 200, html: '<a href="/igualas-y-ensayos/iguala-x">', ms: 10, bytes: 40, cache: 'HIT' }
  assert.equal(evaluateCheck({ needle: 'iguala-x' }, page).outcome, 'ok')
  assert.equal(evaluateCheck({ needle: 'otra', new: true }, page).outcome, 'pendiente-despliegue')
  assert.equal(evaluateCheck({ needle: 'otra', conditional: 'ventana' }, page).outcome, 'fuera-de-ventana')
  assert.equal(evaluateCheck({ needle: 'otra' }, page).outcome, 'falta')
  assert.equal(evaluateCheck({ needle: 'iguala-x', expect: 'absent' }, page).outcome, 'inesperado')
  assert.equal(evaluateCheck({ needle: 'x' }, { status: 500, html: '' }).outcome, 'error')
  const restoration = stalenessReport('restauracion', [])
  assert.equal(restoration.maxBefore, 21600)
  assert.equal(restoration.maxAfter, 0)
  const crew = stalenessReport('iguala', ['igualas', 'agenda', 'hermandad', 'paso', 'guias'])
  assert.deepEqual(crew.staleSections.map((item) => item.section), ['portada'])
  const markdown = renderPilotMarkdown({ base: 'https://x', results: [], pages: new Map(), staleness: [crew] })
  assert.match(markdown, /Retraso al guardar/)
})

test('la documentación lleva la matriz vigente', () => {
  assert.ok(read('docs/HC-PUBLISH-AUTO-01-PROPAGACION.md').includes(renderPropagationMatrixMarkdown()), 'Regenerar la matriz en docs/HC-PUBLISH-AUTO-01-PROPAGACION.md')
})
