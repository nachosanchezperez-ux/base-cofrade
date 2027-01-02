import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  assertCrewPhotoStoragePath,
  crewPhotoFraming,
  crewPhotoStorageRoot,
  crewPhotoTargets,
  defaultCrewPhotoAlt,
  imageDimension,
  normalizeCrewPhotoMode,
  planCoverLink,
} from '../lib/crew-photo-edit.js'
import { crewPhotoCaption, pickCrewEventPhoto } from '../lib/crew-event-photo.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const EVENT = '11111111-1111-4111-8111-111111111111'
const PALIO = '22222222-2222-4222-8222-222222222222'
const MISTERIO = '33333333-3333-4333-8333-333333333333'
const FILE = '44444444-4444-4444-8444-444444444444'

test('una foto del Paso va al Paso y a la convocatoria; un cartel solo a la convocatoria', () => {
  assert.deepEqual(crewPhotoTargets({ mode: 'step', eventId: EVENT, stepIds: [PALIO] }), [
    { entityId: PALIO, role: 'step' },
    { entityId: EVENT, role: 'event' },
  ])
  assert.deepEqual(crewPhotoTargets({ mode: 'poster', eventId: EVENT, stepIds: [PALIO] }), [{ entityId: EVENT, role: 'event' }])
  assert.deepEqual(crewPhotoTargets({ mode: 'event', eventId: EVENT, stepIds: [] }), [{ entityId: EVENT, role: 'event' }])
})

test('con dos Pasos hay que elegir uno, y solo de esta convocatoria', () => {
  assert.throws(() => crewPhotoTargets({ mode: 'step', eventId: EVENT, stepIds: [PALIO, MISTERIO] }), /Elige a qué Paso/)
  assert.equal(crewPhotoTargets({ mode: 'step', eventId: EVENT, stepId: MISTERIO, stepIds: [PALIO, MISTERIO] })[0].entityId, MISTERIO)
  assert.throws(() => crewPhotoTargets({ mode: 'step', eventId: EVENT, stepId: FILE, stepIds: [PALIO] }), /no pertenece/)
  assert.throws(() => normalizeCrewPhotoMode('step', { hasSteps: false }), /no tiene Pasos/)
  assert.throws(() => normalizeCrewPhotoMode('otro'), /foto del paso o un cartel/)
})

test('encuadre: el punto tocado vale para móvil y PC; el cartel se ve entero', () => {
  assert.deepEqual(crewPhotoFraming({ mode: 'step', focusX: '30.04', focusY: 120 }), { fit_mode: 'cover', focus_x: 30, focus_y: 100, mobile_focus_x: 30, mobile_focus_y: 100 })
  assert.equal(crewPhotoFraming({ mode: 'step', focusX: 'x' }).focus_x, 50)
  assert.deepEqual(crewPhotoFraming({ mode: 'poster', focusX: 10 }), { fit_mode: 'contain', focus_x: 50, focus_y: 50, mobile_focus_x: null, mobile_focus_y: null })
})

test('sin duplicar: se reutiliza el enlace existente y la portada anterior pasa a la galería', () => {
  const links = [
    { id: 'old', media_asset_id: 'a1', relation_type: 'cover', is_cover: true },
    { id: 'gal', media_asset_id: 'a2', relation_type: 'gallery', is_cover: false },
    { id: 'hero', media_asset_id: 'a3', relation_type: 'hero', is_cover: false },
  ]
  assert.deepEqual(planCoverLink(links, { mediaAssetId: 'a2' }), { action: 'update', linkId: 'gal', wasCover: false, previousCoverIds: ['old'] })
  assert.deepEqual(planCoverLink(links, { mediaAssetId: 'nuevo' }), { action: 'insert', linkId: null, wasCover: false, previousCoverIds: ['old'] })
  assert.deepEqual(planCoverLink(links, { mediaAssetId: 'a1' }), { action: 'update', linkId: 'old', wasCover: true, previousCoverIds: [] })
  // La portada de una Hermandad no se reconvierte.
  assert.equal(planCoverLink(links, { mediaAssetId: 'a3' }).action, 'insert')
})

test('la subida va a la carpeta del Paso (o de la convocatoria) y no admite rutas ajenas', () => {
  assert.equal(crewPhotoStorageRoot({ mode: 'step', eventId: EVENT, stepId: PALIO }), PALIO)
  assert.equal(crewPhotoStorageRoot({ mode: 'poster', eventId: EVENT, stepId: PALIO }), EVENT)
  assert.equal(assertCrewPhotoStoragePath(`${PALIO}/${FILE}.jpg`, PALIO, 'jpg'), `${PALIO}/${FILE}.jpg`)
  assert.throws(() => assertCrewPhotoStoragePath(`${EVENT}/${FILE}.jpg`, PALIO, 'jpg'), /no pertenece/)
  assert.throws(() => assertCrewPhotoStoragePath(`${PALIO}/../${FILE}.jpg`, PALIO, 'jpg'), /no es válida/)
  assert.throws(() => assertCrewPhotoStoragePath(`${PALIO}/${FILE}.png`, PALIO, 'jpg'), /formato/)
  assert.equal(imageDimension('3024'), 3024)
  assert.equal(imageDimension('-1'), null)
  assert.equal(defaultCrewPhotoAlt({ mode: 'step', stepName: 'Paso de palio', brotherhoodName: 'Hermandad de la Paz' }), 'Paso de palio · Hermandad de la Paz')
  assert.equal(defaultCrewPhotoAlt({ mode: 'poster', eventName: 'Igualá del palio' }), 'Cartel: Igualá del palio')
})

test('la foto compartida por convocatoria y Paso se presenta como foto del Paso, sin cambiar la prioridad', () => {
  const event = { id: 'ev', title: 'Igualá', steps: [{ id: 'misterio', name: 'Misterio', isPrimary: true }, { id: 'palio', name: 'Palio' }] }
  const shared = { path: '/palio.jpg', credit: 'Fotografía · Autor', mediaAssetId: 'm1', focusPosition: '40% 30%', mobileFocusX: 40, mobileFocusY: 30 }
  const covers = new Map([['ev', shared], ['palio', { ...shared, focusPosition: '50% 50%' }], ['misterio', { path: '/misterio.jpg', mediaAssetId: 'm2' }]])
  const photo = pickCrewEventPhoto(event, { covers })
  // 1.º la de la convocatoria (aunque el Paso principal tenga otra), con su encuadre.
  assert.equal(photo.path, '/palio.jpg')
  assert.equal(photo.source, 'step')
  assert.equal(photo.name, 'Palio')
  assert.equal(photo.position, '40% 30%')
  assert.equal(crewPhotoCaption(photo), 'Fotografía de Palio · Autor')
  // Un cartel propio sigue siendo de la convocatoria.
  const poster = pickCrewEventPhoto(event, { covers: new Map([['ev', { path: '/cartel.jpg', mediaAssetId: 'm9', fitMode: 'contain' }], ['misterio', { path: '/misterio.jpg', mediaAssetId: 'm2' }]]) })
  assert.equal(poster.source, 'event')
  assert.equal(poster.fit, 'contain')
})

test('el listado del Panel lleva el lápiz sobre la foto y guarda sin salir', () => {
  const page = read('app/panel/(protected)/igualas-y-ensayos/page.js')
  assert.match(page, /getPanelCrewEvents\(\{ query: q, status, withPhotos: true \}\)/)
  assert.match(page, /<CrewEventPhotoEditor eventId=\{item\.id\}/)
  assert.doesNotMatch(page, /listMonogram/)
  const editor = read('components/panel/CrewEventPhotoEditor.js')
  const sheet = read('components/panel/CrewEventPhotoSheet.js')
  assert.match(sheet, /<dialog/)
  assert.match(sheet, /type="file"/)
  assert.match(sheet, /uploadToSignedUrl/)
  assert.match(editor, /<CrewEventPhotoSheet/)
  assert.match(editor, /router\.refresh\(\)/)
  assert.doesNotMatch(editor + sheet, /router\.push|redirect\(/)
})

test('las acciones exigen editor, reutilizan media_assets/entity_media e invalidan la caché', () => {
  const actions = read('app/panel/(protected)/igualas-y-ensayos/photo-actions.js')
  assert.match(actions, /^'use server'/)
  // Sin redirecciones: también se llaman desde la web pública.
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(/)
  assert.equal((actions.match(/const auth = await panelEditor\(/g) || []).length, 3)
  const frontAuth = read('lib/panel/front-auth.js')
  assert.match(frontAuth, /EDITOR_ROLES = new Set\(\['admin', 'editor'\]\)/)
  assert.match(frontAuth, /needsLogin: true/)
  assert.match(actions, /from\('media_assets'\)\s*\.insert/)
  assert.match(actions, /from\('entity_media'\)\s*\.insert/)
  assert.match(actions, /planCoverLink\(/)
  assert.match(actions, /is_cover: false/)
  assert.match(actions, /revalidateTag\('public-crew-events'/)
  assert.match(actions, /revalidateTag\('public-step-detail'/)
  assert.match(actions, /revalidateTag\('public-brotherhood-detail'/)
  assert.match(actions, /revalidateAgendaPhotos\(\)/)
  assert.match(actions, /revalidatePath\(`\/pasos\/\$\{step\.slug\}`\)/)
  assert.match(actions, /await rollback\(/)
  assert.doesNotMatch(actions, /\.from\('media_assets'\)\.delete\(\)\.eq\('id', existingId\)/)
  const cache = read('lib/supabase/public-directory-cache.js')
  assert.match(cache, /'public-directory-crew-events-photos-v4-packed'\],\s*\/\/[^\n]*\n\s*\{ revalidate: 300, tags: \['public-crew-events'\] \}/)
})

test('desde la web: lápiz solo con sesión del Panel y hoja cargada al tocarlo', () => {
  const front = read('components/CrewFrontEdit.js')
  assert.match(front, /hasPanelSessionCookie\(document\.cookie\)/)
  assert.match(front, /lazy\(\(\) => import\('@\/components\/panel\/CrewEventPhotoSheet'\)\)/)
  assert.match(front, /lazy\(\(\) => import\('@\/components\/panel\/CrewEventQuickSheet'\)\)/)
  assert.match(front, /if \(!visible \|\| !eventId\) return null/)
  const directory = read('components/CrewEventDirectory.js')
  assert.match(directory, /<CrewFrontEdit kind="photo" eventId=\{event\.id\}/)
  assert.match(directory, /<CrewFrontEdit kind="data" eventId=\{event\.id\}/)
  assert.match(directory, /<CrewFrontEdit kind="data" eventId=\{featured\.id\}/)
  assert.match(read('app/igualas-y-ensayos/[slug]/page.js'), /<CrewFrontEdit kind="data" eventId=\{event\.id\}/)
  assert.match(directory, /Object\.hasOwn\(savedPhotos, item\.id\) \? \{ \.\.\.item, photo: savedPhotos\[item\.id\] \}/)
  // La destacada también enseña la foto y se actualiza al guardar (#igualas-destacada-foto).
  assert.match(directory, /data-photo=\{featured\.photo \? 'true' : undefined\}/)
  assert.match(directory, /className=\{styles\.featuredPhoto\}/)
  assert.match(directory, /onSaved=\{\(photo, alsoEventIds\) => savePhoto\(featured\.id, photo, alsoEventIds\)\}/)
  // La hoja no se importa de forma estática en la web pública.
  assert.doesNotMatch(directory, /CrewEventPhotoSheet|CrewEventQuickSheet/)
  const sheet = read('components/panel/CrewEventPhotoSheet.js')
  assert.match(sheet, /auth\.getSession\(\)/)
  assert.match(sheet, /context\?\.canEdit/)
})
