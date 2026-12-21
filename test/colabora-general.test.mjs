import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  CATEGORY_KEYS,
  composeCategoryContribution,
  contributionCategory,
  contributionPayload,
} from '../lib/contributions/categories.js'
import { findEntityByPath, parseEntityKinds, searchContributionEntities } from '../lib/contributions/entity-search.js'
import { contributeHref } from '../lib/contributions/prefill.js'
import {
  acceptanceTarget,
  contributionDuplicateGroups,
  contributionFieldRows,
  crewEventDefaults,
  quickActDefaults,
} from '../lib/contributions/review.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const form = (values) => (name) => values[name] ?? ''
const BARATILLO = '11111111-1111-4111-8111-111111111111'
const SOL = '22222222-2222-4222-8222-222222222222'

const iguala = {
  category: 'igualas',
  entity_id: BARATILLO, entity_kind: 'brotherhood', entity_name: 'El Baratillo',
  crew_kind: 'iguala', step_text: 'Paso de palio', date: '2027-01-16', time: '10:30',
  municipality: 'Sevilla', place: 'Casa Hermandad', foreman: 'Capataz de prueba',
}

test('hay una categoría por cada tipo de aportación del encargo', () => {
  assert.deepEqual(CATEGORY_KEYS, ['igualas', 'cultos', 'musica', 'patrimonio', 'comunicado', 'correccion', 'documentos', 'sugerencia'])
  assert.equal(contributionCategory('correccion').type, 'correction')
  assert.equal(contributionCategory('documentos').type, 'media')
  for (const key of ['igualas', 'cultos', 'musica', 'patrimonio']) assert.equal(contributionCategory(key).type, 'new_record')
})

test('una igualá se compone con título, explicación y payload sin contacto', () => {
  const result = composeCategoryContribution(form(iguala), { today: '2026-12-07' })
  assert.equal(result.error, undefined)
  assert.equal(result.title, 'Igualá · El Baratillo')
  assert.equal(result.contributionType, 'new_record')
  assert.match(result.description, /^Aportación de Colabora · Igualás y ensayos\.\nTipo de cita: Igualá\nHermandad o paso: El Baratillo\nFecha: sábado, 16 de enero de 2027 · 10:30 h\n/)
  assert.match(result.description, /Capataz: Capataz de prueba/)
  const payload = contributionPayload(result)
  assert.deepEqual(payload.entity, { id: BARATILLO, kind: 'brotherhood', name: 'El Baratillo' })
  assert.equal(payload.fields.date, '2027-01-16')
  assert.equal(JSON.stringify(payload).includes('@'), false)
})

test('la entidad aún no registrada entra como texto', () => {
  const result = composeCategoryContribution(form({ ...iguala, entity_id: '', entity_kind: '', entity_name: '', entity_text: 'Hermandad de la Prueba de Écija' }), { today: '2026-12-07' })
  assert.equal(result.entity.id, null)
  assert.match(result.description, /\(aún no está en Hilo Cofrade\)/)
})

test('rechaza lo que no sirve', () => {
  const compose = (values, today = '2026-12-07') => composeCategoryContribution(form(values), { today }).error
  assert.match(compose({ category: 'inventada' }), /Elige qué/)
  assert.match(compose({ ...iguala, entity_id: '', entity_name: '' }), /buscador/)
  assert.match(compose({ ...iguala, date: '2026-12-01' }), /ya ha pasado/)
  assert.match(compose({ ...iguala, crew_kind: 'fiesta' }), /opción de la lista/)
  assert.match(compose({ ...iguala, time: '8pm' }), /20:30/)
  assert.match(compose({ ...iguala, municipality: '' }), /localidad/)
  assert.match(compose({ ...iguala, details: '<b>hola</b>' }), /sin HTML/)
  // Una ficha de un tipo que la categoría no admite no cuenta como elegida.
  assert.match(compose({ ...iguala, entity_kind: 'band' }), /buscador/)
  // Corregir exige elegir la ficha; no admite texto libre.
  assert.match(compose({ category: 'correccion', entity_text: 'Algo', wrong: 'x', right: 'y' }), /ficha que hay que corregir/)
  // Un cambio musical necesita la banda.
  assert.match(compose({ category: 'musica', entity_id: BARATILLO, entity_kind: 'brotherhood', entity_name: 'El Baratillo', music_kind: 'Cambio de banda' }), /banda/)
})

test('cambio musical con Hermandad y banda; foto de un paso; corrección', () => {
  const music = composeCategoryContribution(form({
    category: 'musica', entity_id: BARATILLO, entity_kind: 'brotherhood', entity_name: 'El Baratillo',
    band_id: SOL, band_kind: 'band', band_name: 'Banda del Sol', music_kind: 'Cambio de banda', season: 'Semana Santa 2027',
  }))
  assert.equal(music.title, 'Cambio de banda · El Baratillo')
  assert.match(music.description, /Banda: Banda del Sol/)
  const photo = composeCategoryContribution(form({ category: 'documentos', entity_id: BARATILLO, entity_kind: 'step', entity_name: 'Paso de palio', details: 'Foto del paso en la calle.' }))
  assert.equal(photo.contributionType, 'media')
  const correction = composeCategoryContribution(form({ category: 'correccion', entity_id: BARATILLO, entity_kind: 'brotherhood', entity_name: 'El Baratillo', wrong: 'Año fundacional', right: '1693' }))
  assert.equal(correction.contributionType, 'correction')
  assert.equal(correction.title, 'Corrección · El Baratillo')
})

const directory = [
  { id: BARATILLO, kind: 'brotherhood', name: 'El Baratillo', officialName: 'Hermandad de la Piedad', href: '/hermandades/el-baratillo', context: 'Sevilla' },
  { id: SOL, kind: 'band', name: 'Banda del Sol', officialName: 'Banda de Cornetas y Tambores Nuestra Señora del Sol', href: '/bandas/sol', context: 'Sevilla' },
  { id: '33333333-3333-4333-8333-333333333333', kind: 'step', name: 'Paso de palio de la Piedad', href: '/pasos/palio-piedad', context: 'El Baratillo · Sevilla' },
  { id: '44444444-4444-4444-8444-444444444444', kind: 'march', name: 'Baratillo', href: '/marchas/x' },
]

test('el buscador de fichas filtra por tipo y no devuelve datos internos', () => {
  assert.deepEqual(searchContributionEntities(directory, 'b'), [])
  const results = searchContributionEntities(directory, 'baratillo')
  assert.deepEqual(results.map((item) => item.kind), ['brotherhood', 'step'])
  assert.deepEqual(Object.keys(results[0]).sort(), ['context', 'href', 'id', 'kind', 'label', 'name'])
  assert.deepEqual(searchContributionEntities(directory, 'sol', { kinds: ['band'] }).map((item) => item.id), [SOL])
  assert.deepEqual(searchContributionEntities(directory, 'piedad', { kinds: ['brotherhood'] }).map((item) => item.id), [BARATILLO])
  assert.deepEqual(parseEntityKinds('band,march,step'), ['band', 'step'])
  assert.equal(findEntityByPath(directory, '/hermandades/el-baratillo').id, BARATILLO)
  assert.equal(findEntityByPath(directory, '/marchas/x'), null)
})

test('los accesos llevan la ficha y la categoría', () => {
  assert.equal(contributeHref({ category: 'igualas' }), '/colabora?categoria=igualas#aportacion')
  assert.equal(
    contributeHref({ path: '/pasos/palio-piedad', name: 'Paso de palio', category: 'documentos' }),
    '/colabora?ficha=%2Fpasos%2Fpalio-piedad&nombre=Paso+de+palio&categoria=documentos#aportacion',
  )
  assert.equal(contributeHref({ category: 'inventada' }), '/colabora')
})

test('la bandeja precarga el alta sin volver a teclear', () => {
  const contribution = {
    id: '55555555-5555-4555-8555-555555555555', title: 'Besamanos · El Baratillo', category: 'cultos',
    payload: { entity: { id: BARATILLO, kind: 'brotherhood', name: 'El Baratillo' }, fields: { act_kind: 'Besamanos', date: '2026-12-08', time: '10:00', municipality: 'Sevilla', place: 'Capilla de la Piedad', details: 'Todo el día.' } },
  }
  const act = quickActDefaults(contribution, { municipalities: [{ id: 'm1', name: 'Sevilla' }], brotherhoodIds: new Set([BARATILLO]) })
  assert.deepEqual(act, {
    contributionId: contribution.id, title: '', description: 'Todo el día.', typeKey: 'besamanos', brotherhoodId: BARATILLO,
    startDate: '2026-12-08', endDate: '', time: '10:00', municipalityId: 'm1', placeText: 'Capilla de la Piedad',
  })
  assert.equal(quickActDefaults({ ...contribution, payload: { fields: { act_kind: 'Rosario', time: '07:00' } } }).typeKey, 'rosario-aurora')
  assert.equal(acceptanceTarget(contribution).href, `/panel/agenda/nuevo?aportacion=${contribution.id}`)

  const crew = crewEventDefaults({ id: 'x', category: 'igualas', payload: contributionPayload(composeCategoryContribution(form(iguala))) }, { municipalities: [{ id: 'm1', name: 'sevilla' }] })
  assert.equal(crew.name, 'Igualá del Paso de palio · El Baratillo')
  assert.equal(crew.brotherhoodId, BARATILLO)
  assert.equal(crew.municipalityId, 'm1')
  assert.match(crew.summary, /^Capataz: Capataz de prueba\./)
  assert.equal(acceptanceTarget({ id: 'x', category: 'igualas' }).kind, 'crew')
  assert.equal(acceptanceTarget({ id: 'x', category: 'patrimonio' }).kind, 'entity')
  assert.ok(contributionFieldRows(contribution).some(([label, value]) => label === 'Tipo de acto' && value === 'Besamanos'))
  // Aportaciones antiguas, sin categoría: se parte del título y la explicación.
  assert.equal(quickActDefaults({ id: 'y', title: 'Rosario', description: 'Texto antiguo' }).description, 'Texto antiguo')
})

test('detecta aportaciones duplicadas en la cola', () => {
  const base = { entity_id: BARATILLO, category: 'igualas', payload: { fields: { date: '2027-01-16' } } }
  const groups = contributionDuplicateGroups([
    { id: 'a', title: 'Igualá · El Baratillo', ...base },
    { id: 'b', title: 'Igualá del palio', ...base },
    { id: 'c', title: 'Otra cosa distinta', entity_id: SOL, category: 'musica', payload: {} },
  ])
  assert.deepEqual(groups.get('a'), ['b'])
  assert.equal(groups.has('c'), false)
})

test('el formulario reutiliza el envío seguro y conserva los campos ante un error', () => {
  const formSource = read('app/colabora/ContributionForm.js')
  assert.match(formSource, /name="category"/)
  assert.match(formSource, /<form onSubmit=\{submit\}/)
  assert.doesNotMatch(formSource, /<form[^>]*\saction=/)
  assert.match(formSource, /prepareAttachments\(data\.getAll\('attachments'\)\)/)
  assert.match(formSource, /name="website"/)
  assert.match(formSource, /name="form_ticket"/)
  const attachments = read('app/colabora/prepareAttachments.js')
  assert.match(attachments, /MAX_TOTAL_BYTES = 4 \* 1024 \* 1024/)
  assert.match(attachments, /const STEPS = \[\[MAX_SIDE, 0\.85\]/)
  const action = read('app/colabora/actions.js')
  assert.ok(action.indexOf('composeCategoryContribution') < action.indexOf('parseContributionForm(formData'), 'la categoría se compone antes de validar')
  assert.ok(action.indexOf('verifyTurnstile({') < action.indexOf('verifiedEntity(supabase, composed.entity'), 'la ficha se consulta después del CAPTCHA')
  assert.match(action, /\.eq\('status', 'published'\)/)
  assert.match(action, /missingCategoryColumns/)
  assert.match(action, /status: 'pending'/)
  assert.doesNotMatch(action, /status: ['"]published['"]/)
})

test('los formularios sueltos redirigen al único y los accesos están integrados', () => {
  assert.match(read('app/colabora/acto/page.js'), /redirect\('\/colabora\?categoria=cultos#aportacion'\)/)
  assert.match(read('app/colabora/cruceta/page.js'), /redirect\('\/colabora\?categoria=musica#aportacion'\)/)
  assert.match(read('app/pasos/[slug]/page.js'), /<ContributeToEntity\s+path=\{`\/pasos\/\$\{slug\}`\}/)
  assert.match(read('app/igualas-y-ensayos/page.js'), /category: 'igualas'/)
  assert.match(read('app/igualas-y-ensayos/[slug]/page.js'), /category: 'igualas'/)
  assert.match(read('app/bandas/page.js'), /category: 'musica'/)
  assert.match(read('app/semana-santa/2027/cambios-musicales/page.js'), /category: 'musica'/)
  const route = read('app/api/colabora/fichas/route.js')
  assert.match(route, /getPublicEntityDirectory/)
  assert.match(route, /noindex, nofollow/)
})

test('la bandeja solo deja resolver a editores, audita y vincula sin publicar', () => {
  const actions = read('app/panel/(protected)/aportaciones/actions.js')
  for (const name of ['updateContributionContentAction', 'acceptContributionToEntityAction', 'rejectContributionAction']) {
    assert.match(actions, new RegExp(`export async function ${name}\\(formData\\) \\{\\n  const user = await requirePanelEditor\\(\\)`))
  }
  assert.doesNotMatch(actions, /from\(['"](?:entities|outings|cults|events)['"]\)\.(?:insert|update)/)
  const links = read('lib/panel/contribution-links.js')
  assert.match(links, /from\('audit_log'\)\.insert/)
  assert.match(read('app/panel/(protected)/agenda/nuevo/actions.js'), /linkContributionToObject\(supabase, user, contributionId/)
  assert.match(read('app/panel/(protected)/igualas-y-ensayos/actions.js'), /linkContributionToObject\(supabase, user, contributionId, \{ type: 'crew_event'/)
  const page = read('app/panel/(protected)/aportaciones/page.js')
  assert.match(page, /Posibles duplicados/)
  // Desde HC-PANEL-360 · C2 el correo solo lo ve la administración.
  assert.match(page, /user\.role === 'admin' \? \(focused\.contact_email/)
})

test('las claves de prueba de Turnstile solo sirven fuera de producción', () => {
  const security = read('lib/contributions/security.js')
  assert.match(security, /TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA'/)
  assert.match(security, /env\.VERCEL_ENV !== 'production' && env\.TURNSTILE_SECRET_KEY === TURNSTILE_TEST_SECRET/)
  assert.match(security, /!\(process\.env\.VERCEL_ENV === 'production' && secretKey === TURNSTILE_TEST_SECRET\)/)
  // Con claves reales se siguen exigiendo acción y dominio.
  assert.ok(security.indexOf('if (isTurnstileTestMode()) return true') < security.indexOf('result.action !== CONTRIBUTION_TURNSTILE_ACTION'))
})
