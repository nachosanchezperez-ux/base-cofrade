import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { agendaPhotoEditTarget } from '../lib/agenda-event-photo.js'
import { buildInmaculadaRoute } from '../lib/inmaculada-route.js'

// HC-AGENDA-LAPIZ-01 · Lápiz para la foto de la imagen titular desde las
// tarjetas de la Agenda y de las rutas de besamanos, con la sesión del Panel.

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const IMAGE = { kind: 'image', name: 'Nuestra Señora de la Esperanza de Guillena', href: '/imagenes/esperanza-guillena', entityId: '0b6f6c2e-1b7a-4a0c-9d5e-2f1c3b4a5d6e' }
const STEP = { kind: 'step', name: 'Paso de palio', href: '/pasos/palio', entityId: '6a1e2c3d-4b5a-4c6d-8e7f-9a0b1c2d3e4f' }

test('el lápiz apunta a la imagen titular del acto', () => {
  // Sin foto (escudo o inicial): «Añadir foto».
  assert.deepEqual(agendaPhotoEditTarget({ title: 'Besamanos', relations: [STEP, IMAGE], imageKind: 'crest' }), { id: IMAGE.entityId, name: IMAGE.name, hasPhoto: false })
  // Ya con la foto del titular: «Cambiar foto».
  assert.equal(agendaPhotoEditTarget({ relations: [IMAGE], photo: { source: 'titular' } }).hasPhoto, true)
  assert.equal(agendaPhotoEditTarget({ relations: [IMAGE], imageSource: 'titular' }).hasPhoto, true)
})

test('sin imagen enlazada o con foto propia del acto, no hay lápiz', () => {
  assert.equal(agendaPhotoEditTarget({ relations: [] }), null)
  assert.equal(agendaPhotoEditTarget({ relations: [STEP] }), null)
  assert.equal(agendaPhotoEditTarget({}), null)
  // La foto del propio culto o salida manda: cambiar la del titular no la cambiaría.
  assert.equal(agendaPhotoEditTarget({ relations: [IMAGE], photo: { source: 'event' } }), null)
  assert.equal(agendaPhotoEditTarget({ relations: [IMAGE], imageSource: 'event' }), null)
})

test('las paradas de las rutas de besamanos llevan su lápiz', () => {
  const route = buildInmaculadaRoute([
    { id: 'c1', key: 'devotions:c1', category: 'devotions', categoryLabel: 'Besamanos', title: 'Besamanos a Nuestra Señora de la Esperanza de Guillena', date: '2026-12-18', municipality: 'Guillena', relations: [IMAGE], imageKind: 'crest', crestPath: '/escudo.png', photo: null },
  ], '2026-12-17', { start: '2026-12-15', end: '2026-12-21' })
  const stop = route.days.flatMap((day) => day.towns.flatMap((town) => town.stops))[0]
  assert.deepEqual(stop.photoEdit, { id: IMAGE.entityId, name: IMAGE.name, hasPhoto: false })
})

test('guarda la portada de la imagen, como el Panel, y refresca Agenda y ficha', () => {
  const actions = read('app/panel/(protected)/hermandades/foto-portada-actions.js')
  assert.match(actions, /image: 'Imagen'/)
  assert.match(actions, /from\('brotherhood_images'\)\.select\('brotherhood_entity_id'\)\.eq\('image_entity_id'/)
  assert.match(actions, /revalidateTag\('public-image-detail'/)
  assert.match(actions, /revalidateAgendaPhotos\(\)/)
  assert.match(actions, /front_agenda_image_cover/)
  // Misma carpeta que su multimedia en el Panel: {id de la imagen}/archivo.
  assert.match(actions, /COVER_TYPES\.includes\(entity\.entity_type\) \? entity\.id : `patrimonio\//)
})

test('el lápiz va en la miniatura de la Agenda y de las rutas, y la hoja conoce el tipo', () => {
  // HC-AGENDA-DIA-07: en la Agenda, el lápiz de la tarjeta y de la ficha (foto del acto, titular, escudo y datos).
  assert.match(read('components/AgendaDayBoard.js'), /import AgendaFrontEdit from '@\/components\/AgendaFrontEdit'/)
  assert.match(read('lib/agenda-front-edit.js'), /kind: 'image'/)
  assert.match(read('components/InmaculadaRoute.js'), /<FrontPhotoEdit kind="image" placement="agenda"/)
  assert.match(read('app/agenda-cofrade/page.js'), /imageSource: item\.photo\?\.source/)
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /image: \{\n\s+label: 'Foto de la imagen'/)
  assert.match(read('components/FrontPhotoEdit.js'), /agenda: styles\.savedAgenda/)
  // Un botón no puede quedar dentro de un bloque oculto a los lectores de pantalla.
  assert.doesNotMatch(read('components/InmaculadaRoute.js'), /className=\{styles\.visual\} aria-hidden="true"/)
})
