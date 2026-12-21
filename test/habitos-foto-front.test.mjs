import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('túnica: lápiz sobre la imagen y, sin imagen, botón que ocupa el hueco', () => {
  const habit = read('components/BrotherhoodChapterHabit.js')
  assert.match(habit, /<FrontPhotoEdit kind="habit" targetId=\{habit\.id\} targetName=\{habit\.nombre\} hasPhoto \/>\n    <\/figure>/)
  assert.match(habit, /: <FrontPhotoEdit kind="habit" targetId=\{habit\.id\} targetName=\{habit\.nombre\} placement="empty" \/>\}/)
  assert.doesNotMatch(habit, /FrontPhotoSheet|'use client'/)
  assert.match(read('components/BrotherhoodChapterHabit.module.css'), /\.figure \{\n  position: relative;/)
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /EMPTY_LABELS = \{ outing: 'Añadir foto', habit: 'Añadir dibujo o foto', crossGuide: 'Añadir foto', step: 'Añadir foto', piece: 'Añadir foto'(?:, [a-zA-Z]+: '[^']+')* \}/)
  // Sin imagen (placement="empty"), el botón ocupa el hueco; con ella, el lápiz.
  assert.match(front, /const addsInGap = placement === 'empty' \|\| placement === 'crestEmpty'/)
  assert.match(front, /const addButton = \(addsInGap && !showSaved\) \|\| \(placement === 'inline' && !saved\)/)
  assert.match(front, /: addButton \? styles\.empty : styles\.pencil/)
})

test('hoja común para salida y túnica, cada una con sus acciones', () => {
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /from '@\/app\/panel\/\(protected\)\/agenda\/foto-salida-actions'/)
  assert.match(sheet, /from '@\/app\/panel\/\(protected\)\/hermandades\/foto-habito-actions'/)
  assert.match(sheet, /idField: 'habit_id'/)
  assert.match(sheet, /idField: 'outing_id'/)
  // La túnica no tiene crédito ni «foto/cartel»: se ve siempre entera.
  assert.match(sheet, /habit: \{[\s\S]*?presentations: false,\n    credit: false,/)
})

test('acción del hábito: sin redirecciones, solo editores, ruta propia y anterior conservada', () => {
  const actions = read('app/panel/(protected)/hermandades/foto-habito-actions.js')
  assert.match(actions, /^'use server'/)
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
  assert.equal((actions.match(/const auth = await panelEditor\(\)\n  if \(auth\.error\) return auth/g) || []).length, 3)
  assert.match(actions, /habitos\/\$\{habit\.brotherhood_entity_id\}\/\$\{habit\.id\}/)
  assert.match(actions, /assertStoredImageUpload\(/)
  // Como el Panel: se guarda la ruta del almacenamiento, no la URL pública.
  assert.match(actions, /image_path: storagePath,/)
  assert.doesNotMatch(actions, /remove\(\[previous/)
  assert.match(actions, /previous: \{ image_path: habit\.image_path/)
  assert.match(actions, /source: 'front_habit_photo'/)
  assert.match(actions, /revalidateTag\('public-brotherhood-detail'/)
})

test('la foto guardada se ve al momento y la página se pide otra vez al regenerarse', () => {
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /export function swapRenderedImage\(anchor, photo\)/)
  assert.match(front, /image\.removeAttribute\('srcset'\)/)
  // Solo se sustituye si la tarjeta tenía foto (si no, podría ser un escudo).
  assert.match(front, /if \(!\(hasPhoto && swapRenderedImage\(buttonRef\.current, photo\)\)\) \{\n\s+setSaved\(placement === 'bandCard' \? \{ \.\.\.photo, box: mediaBox\(buttonRef\.current\) \} : photo\)/)
  assert.match(front, /timer\.current = window\.setTimeout\(\(\) => router\.refresh\(\), SECOND_REFRESH_MS\)/)
  assert.match(front, /<figure className=\{[^}]*styles\.savedFigure\}/)
  assert.match(read('components/CrewFrontEdit.js'), /onSaved=\{\(\) => \{ router\.refresh\(\); window\.setTimeout\(\(\) => router\.refresh\(\), 6000\) \}\}/)
})
