import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { documentedHabits } from '../lib/brotherhood-habits.js'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('la ficha omite el hábito vacío pero admite una ilustración publicada sin descripción', () => {
  assert.deepEqual(documentedHabits([{ id: 'empty', nombre: 'Hábito nazareno' }]), [])
  assert.deepEqual(documentedHabits([{ id: 'photo', nombre: 'Hábito nazareno', imagenPath: '/archivo.png' }]).map(item => item.id), ['photo'])
})

test('los borradores se consultan solo desde la isla de editor y no viajan en la ficha pública', () => {
  const action = read('app/panel/(protected)/hermandades/foto-habito-actions.js')
  const island = read('components/FrontPendingHabitEdits.js')
  const page = read('app/hermandades/[slug]/page.js')
  const loader = read('lib/supabase/brotherhoods.js')
  const list = action.slice(action.indexOf('export async function listHabitPhotoTargetsAction'), action.indexOf('function storageRoot'))
  assert.match(list, /const auth = await panelEditor\(\)/)
  assert.match(list, /if \(auth\.error\) return auth/)
  assert.match(list, /\.eq\('brotherhood_entity_id', brotherhoodId\)/)
  assert.match(list, /\.neq\('status', 'archived'\)/)
  assert.doesNotMatch(list, /\.insert\(|\.update\(/)
  const publicHabits = loader.slice(loader.indexOf(".from('brotherhood_habits')"), loader.indexOf(".from('heritage_assets')"))
  assert.match(publicHabits, /\.eq\('status', 'published'\)/)
  assert.match(island, /if \(!brotherhoodId \|\| !hasPanelSessionCookie\(document.cookie\)\) return/)
  assert.match(island, /listHabitPhotoTargetsAction\(brotherhoodId\)/)
  assert.match(island, /filter\(\(habit\) => !rendered\.has\(habit\.id\)\)/)
  assert.match(island, /if \(!targets/)
  assert.match(page, /FrontPendingHabitEdits key=\{h.id\} brotherhoodId=\{h.id\}/)
})

test('la hoja de edición reutiliza el ID del hábito y subida firmada, sin publicarlo', () => {
  const action = read('app/panel/(protected)/hermandades/foto-habito-actions.js')
  const island = read('components/FrontPendingHabitEdits.js')
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(island, /kind="habit" targetId=\{habit.id\}/)
  assert.match(sheet, /uploadToSignedUrl/)
  assert.match(sheet, /Este hábito aún no está publicado/)
  assert.match(action, /\.from\('brotherhood_habits'\)\.update\(payload\)\.eq\('id', habit.id\)/)
  const payload = action.slice(action.indexOf('const payload = {'), action.indexOf('const updated ='))
  assert.match(payload, /image_path: storagePath/)
  assert.doesNotMatch(payload, /status\s*:/)
})


test('el editor privado acompaña a la túnica en las tres variantes de ficha', () => {
  const page = read('app/hermandades/[slug]/page.js')
  const section = page.slice(page.indexOf('const pendingHabitEdits'), page.indexOf('const outingsSection'))
  assert.match(section, /<BrotherhoodChapterHabit habits=\{chapterHabits\} \/>\{pendingHabitEdits\}/)
  assert.match(section, /\{pendingHabitEdits\}\s*<\/>\);/)
  assert.equal((page.match(/<FrontPendingHabitEdits\b/g) || []).length, 1)
  assert.match(read('components/BrotherhoodReadingLayout.js'), /!h\.habitos\?\.length \? slots\.habit : null/)
  assert.match(read('components/BrotherhoodChaptersLayout.js'), /isPenitencia && streetHost === 'historia' \? slots\.habit : null/)
})
