import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('portada: lápiz de foto en salidas, rosarios y destacados, fuera del enlace', () => {
  const types = read('components/HomeAgendaTypes.js')
  assert.equal((types.match(/<FrontPhotoEdit kind="outing" targetId=\{card\.id\}/g) || []).length, 2)
  // El botón no puede ir dentro de un <Link>: va de hermano, en un contenedor relativo.
  assert.match(types, /<\/Link>\n    <FrontPhotoEdit kind="outing" targetId=\{card\.id\}/)
  assert.match(types, /<\/Link>\n                  <FrontPhotoEdit kind="outing" targetId=\{card\.id\}/)
  assert.match(types, /<li key=\{card\.key\} className=\{styles\.editable\}>/)
  assert.match(read('components/HomeAgendaTypes.module.css'), /\.editable \{ position: relative; \}/)
  assert.match(read('components/HomeFeaturedOuting.js'), /<FrontPhotoEdit kind="outing" targetId=\{featuredOuting\.id\}/)
})

test('el lápiz solo existe con sesión del Panel y la hoja se carga al tocarlo', () => {
  const front = read('components/FrontPhotoEdit.js')
  assert.match(front, /^'use client'/)
  assert.match(front, /hasPanelSessionCookie\(document\.cookie\)/)
  assert.match(front, /if \(!visible \|\| !targetId\) return null/)
  assert.match(front, /lazy\(\(\) => import\('@\/components\/panel\/FrontPhotoSheet'\)\)/)
  assert.match(front, /event\.preventDefault\(\); event\.stopPropagation\(\)/)
  assert.doesNotMatch(read('components/HomeAgendaTypes.js') + read('components/HomeFeaturedOuting.js'), /FrontPhotoSheet/)
})

test('acción: sin redirecciones, solo editores, ruta firmada propia y foto anterior conservada', () => {
  const actions = read('app/panel/(protected)/agenda/foto-salida-actions.js')
  assert.match(actions, /^'use server'/)
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
  assert.equal((actions.match(/const auth = await panelEditor\(\)\n  if \(auth\.error\) return auth/g) || []).length, 2)
  assert.match(actions, /const auth = await panelEditor\(\{ editing: false \}\)/)
  assert.match(actions, /salidas\/\$\{outingId\}/)
  assert.match(actions, /assertStoredImageUpload\(/)
  assert.match(actions, /hero_image_fit: value\(formData, 'presentation'\) === 'contain' \? 'contain' : 'cover'/)
  // Desde la web no se borra la foto anterior: queda en la auditoría.
  assert.doesNotMatch(actions, /remove\(\[previous/)
  assert.match(actions, /previous: \{ path: outing\.hero_image_path/)
  assert.match(actions, /source: 'front_outing_photo'/)
  assert.match(actions, /revalidateAgendaPhotos\(\)/)
  assert.match(actions, /revalidatePath\('\/'\)/)
})
