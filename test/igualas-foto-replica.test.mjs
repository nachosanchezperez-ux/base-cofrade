import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CREW_PHOTO_SIBLING_LIMIT, crewPhotoPreviousAssets, crewPhotoSiblings } from '../lib/crew-photo-edit.js'

// #igualas-foto-replica: si una igualá enseña una foto que también es la
// portada propia de otras igualás o ensayos, al cambiarla se cambia en todas.

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const covers = { ev1: { mediaAssetId: 'a-old' }, paso: { mediaAssetId: 'a-paso' } }

test('fotos que se están cambiando: la de la convocatoria y, como foto del Paso, la anterior del Paso', () => {
  assert.deepEqual(crewPhotoPreviousAssets({ mode: 'event', eventId: 'ev1', covers }), ['a-old'])
  assert.deepEqual(crewPhotoPreviousAssets({ mode: 'poster', eventId: 'ev1', covers }), ['a-old'])
  assert.deepEqual(crewPhotoPreviousAssets({ mode: 'step', eventId: 'ev1', stepId: 'paso', covers }), ['a-old', 'a-paso'])
  assert.deepEqual(crewPhotoPreviousAssets({ mode: 'step', eventId: 'ev2', stepId: 'paso', covers }), ['a-paso'])
  assert.deepEqual(crewPhotoPreviousAssets({ mode: 'event', eventId: 'ev2', covers }), [])
})

test('solo igualás y ensayos de la misma Hermandad, nunca la propia ni otras fichas', () => {
  const links = [
    { entity_id: 'ev1', is_cover: true },
    { entity_id: 'ev2', is_cover: true },
    { entity_id: 'ev3', is_cover: true },
    { entity_id: 'ev4', is_cover: true },
    { entity_id: 'ev5', is_cover: false },
    { entity_id: 'paso', is_cover: true },
    { entity_id: 'culto', is_cover: true },
  ]
  const events = [
    { entity_id: 'ev1', event_category: 'crew_call', brotherhood_entity_id: 'hdad' },
    { entity_id: 'ev2', event_category: 'crew_call', brotherhood_entity_id: 'hdad' },
    { entity_id: 'ev3', event_category: 'crew_call', brotherhood_entity_id: 'otra' },
    { entity_id: 'ev4', event_category: 'crew_call', brotherhood_entity_id: 'hdad' },
    { entity_id: 'ev5', event_category: 'crew_call', brotherhood_entity_id: 'hdad' },
    { entity_id: 'culto', event_category: 'cult', brotherhood_entity_id: 'hdad' },
  ]
  assert.deepEqual(crewPhotoSiblings({ links, events, eventId: 'ev1', brotherhoodId: 'hdad' }), ['ev2', 'ev4'])
  assert.deepEqual(crewPhotoSiblings({ links, events, eventId: 'ev1', brotherhoodId: '' }), [])
  const many = Array.from({ length: 80 }, (_, index) => `e${index}`)
  assert.equal(crewPhotoSiblings({
    links: many.map((id) => ({ entity_id: id, is_cover: true })),
    events: many.map((id) => ({ entity_id: id, event_category: 'crew_call', brotherhood_entity_id: 'hdad' })),
    eventId: 'x',
    brotherhoodId: 'hdad',
  }).length, CREW_PHOTO_SIBLING_LIMIT)
})

test('la acción cambia también las hermanas, lo audita y lo deshace si algo falla', () => {
  const actions = read('app/panel/(protected)/igualas-y-ensayos/photo-actions.js')
  assert.match(actions, /const previousAssetIds = crewPhotoPreviousAssets\(\{ mode, eventId: context\.event\.id, stepId: step\?\.id, covers: context\.covers \}\)/)
  assert.match(actions, /const siblingIds = await findSiblingEvents\(supabase, context, previousAssetIds\)/)
  assert.match(actions, /for \(const target of \[\.\.\.targets, \.\.\.siblingIds\.map\(\(entityId\) => \(\{ entityId, role: 'sibling' \}\)\)\]\)/)
  assert.match(actions, /\.in\('media_asset_id', assetIds\)\n\s+\.eq\('is_cover', true\)/)
  assert.match(actions, /\.eq\('entity_type', 'event'\)\.neq\('status', 'archived'\)/)
  assert.match(actions, /replicated_event_ids: siblingIds,/)
  assert.match(actions, /alsoEventIds: siblingIds,/)
  // Cada portada cambiada guarda su deshacer: el mismo rollback de siempre.
  assert.match(actions, /undos\.push\(undo\)/)
  assert.match(actions, /await rollback\(supabase, undos,/)
})

test('la web pinta la foto en todas las tarjetas que la tenían y pide la página nueva', () => {
  assert.match(read('components/panel/CrewEventPhotoSheet.js'), /onSaved\(result\.photo, result\.alsoEventIds \|\| \[\]\)/)
  const front = read('components/CrewFrontEdit.js')
  assert.match(front, /onSaved=\{\(photo, alsoEventIds = \[\]\) => \{\n\s+onSaved\?\.\(photo, alsoEventIds\)/)
  assert.match(front, /window\.setTimeout\(\(\) => router\.refresh\(\), 6000\)/)
  const directory = read('components/CrewEventDirectory.js')
  assert.match(directory, /for \(const other of alsoEventIds \|\| \[\]\) if \(other && other !== id\) next\[other\] = photo/)
})
