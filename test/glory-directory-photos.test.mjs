import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('Glory directory renders outing photographs when hero images exist', async () => {
  const component = await read('components/GloryDirectory.js')
  // HC-AGENDA-DIA-06: tarjetas del tablero con la foto de la salida o el escudo.
  assert.match(component, /imagePath: outing\.heroImagePath \|\| outing\.crestPath/)
  assert.match(component, /imageAlt: outing\.heroImagePath \? outing\.heroImageAlt/)
  assert.match(component, /visual=\{gloryVisual\(featured\)\}/)
  assert.match(component, /visual=\{gloryVisual\(outing\)\}/)
  assert.doesNotMatch(component, /unoptimized=/)
})

test('Glory procession photographs stay visible on mobile cards', async () => {
  const board = await read('components/AgendaDayBoard.module.css')
  assert.match(board, /\.frame \{/)
  assert.match(board, /\.visual\[data-kind='crest'\]/)
})
