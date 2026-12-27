import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEFAULT_FOCUS,
  focusColumns,
  focusFromPoint,
  focusPosition,
  linkFocus,
  nudgeFocus,
  parseFocus,
  sameFocus,
} from '../lib/photo-focus.js'

// #pasos-encuadre: en la foto de un paso se elige con el lápiz qué parte queda
// a la vista cuando el hueco la recorta (la cabeza del Señor, por ejemplo).

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('el punto se limita a la foto y se guarda igual en escritorio y móvil', () => {
  assert.deepEqual(parseFocus('22.44', '18'), { x: 22.4, y: 18 })
  assert.deepEqual(parseFocus(-5, 140), { x: 0, y: 100 })
  assert.equal(parseFocus('', '10'), null)
  assert.equal(parseFocus('a', '10'), null)
  assert.deepEqual(focusColumns({ x: 40, y: 12 }), { focus_x: 40, focus_y: 12, mobile_focus_x: 40, mobile_focus_y: 12 })
  assert.equal(focusPosition({ x: 40, y: 12 }), '40% 12%')
})

test('el punto guardado: manda el móvil; sin datos, el centro', () => {
  assert.deepEqual(linkFocus({ focus_x: '50.00', focus_y: '50.00', mobile_focus_x: null, mobile_focus_y: null }), { x: 50, y: 50 })
  assert.deepEqual(linkFocus({ focus_x: 30, focus_y: 40, mobile_focus_x: 35, mobile_focus_y: 15 }), { x: 35, y: 15 })
  assert.deepEqual(linkFocus(null), DEFAULT_FOCUS)
  assert.equal(sameFocus({ x: 50, y: 50 }, { x: 50.02, y: 49.98 }), true)
  assert.equal(sameFocus({ x: 50, y: 50 }, { x: 50, y: 20 }), false)
})

test('tocar o usar las flechas mueve el punto', () => {
  const rect = { left: 10, top: 20, width: 200, height: 400 }
  assert.deepEqual(focusFromPoint({ clientX: 110, clientY: 60 }, rect), { x: 50, y: 10 })
  assert.deepEqual(focusFromPoint({ clientX: 500, clientY: -10 }, rect), { x: 100, y: 0 })
  assert.deepEqual(nudgeFocus({ x: 50, y: 50 }, 'ArrowUp'), { x: 50, y: 48 })
  assert.deepEqual(nudgeFocus({ x: 50, y: 50 }, 'ArrowLeft', true), { x: 40, y: 50 })
  assert.equal(nudgeFocus({ x: 50, y: 50 }, 'Enter'), null)
})

test('la acción guarda solo el encuadre del vínculo actual, con auditoría, y al subir guarda el punto elegido', () => {
  const actions = read('app/panel/(protected)/hermandades/foto-portada-actions.js')
  assert.match(actions, /export async function saveEntityCoverFocusAction\(formData\)/)
  assert.match(actions, /if \(!COVER_TYPES\.includes\(context\.entity\.entity_type\)\) throw new Error\('Esta foto se ve entera: no tiene encuadre\.'\)/)
  assert.match(actions, /\.from\('entity_media'\)\.update\(focusColumns\(focus\)\)\.eq\('id', context\.currentLink\.id\)\.select\('id'\)/)
  assert.match(actions, /source: context\.entity\.entity_type === 'image' \? 'front_agenda_image_focus' : 'front_cortejo_focus'/)
  assert.match(actions, /previous: \{\n\s+focus_x: context\.currentLink\.focus_x \?\? null,/)
  assert.match(actions, /\.\.\.\(focus \? focusColumns\(focus\) : \{\}\),/)
  assert.match(actions, /focus: linkFocus\(context\.currentLink\),/)
  // No borra nada nuevo: solo el deshacer de una subida fallida.
  assert.equal((actions.match(/\.delete\(\)/g) || []).length, 2)
})

test('hoja del paso: tocar la foto fija el punto, con vistas de cortejo y tarjetas', () => {
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /step: \{[\s\S]*?focus: \{\n\s+save: saveEntityCoverFocusAction,\n\s+frames: \[\{ label: 'Cortejo', aspect: '4 \/ 5' \}, \{ label: 'Tarjetas', aspect: '4 \/ 3' \}\],/)
  assert.match(sheet, /className=\{styles\.focusFrame\}/)
  assert.match(sheet, /onPointerDown=\{\(event\) => \{ dragging\.current = true;/)
  assert.match(sheet, /formData\.set\('focus_x', String\(focus\.x\)\)/)
  assert.match(sheet, /onClick=\{upload \? save : saveDetails\}/)
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /export function refocusRenderedImage\(anchor, focusPosition\)/)
  assert.match(front, /if \(photo\?\.creditOnly && photo\.focusPosition && hasPhoto\) refocusRenderedImage\(buttonRef\.current, photo\.focusPosition\)/)
})

test('el cortejo usa el encuadre guardado antes que el fijo por paso', () => {
  assert.match(read('components/BrotherhoodChapterProcession.js'), /objectPosition: photoPosition\(step\.media\) \|\| step\.framing \|\| 'center'/)
})
