import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gloryDisplayTitle, gloryRepeatsBrotherhood } from '../lib/glory-display.js'

test('glorias: no se repite el nombre cuando el título coincide con la Hermandad', () => {
  const title = gloryDisplayTitle('Procesión de la Pura y Limpia del Postigo 2026', 2026)
  assert.equal(title, 'Pura y Limpia del Postigo')
  assert.equal(gloryRepeatsBrotherhood(title, 'Pura y Limpia del Postigo'), true)
  assert.equal(gloryRepeatsBrotherhood('Divina Pastora de Santa Marina', 'Hermandad de la Divina Pastora de Santa Marina'), true)
  assert.equal(gloryRepeatsBrotherhood('Rosario de la Aurora', 'Pura y Limpia del Postigo'), false)
  assert.equal(gloryRepeatsBrotherhood('', ''), false)
})

test('glorias: el listado, la destacada y la ficha usan la comprobación', () => {
  assert.equal((readFileSync(new URL('../components/GloryDirectory.js', import.meta.url), 'utf8').match(/gloryRepeatsBrotherhood\(/g) || []).length >= 3, true)
  assert.match(readFileSync(new URL('../app/procesiones-de-gloria/[slug]/page.js', import.meta.url), 'utf8'), /gloryRepeatsBrotherhood\(displayTitle, item\.brotherhoodName\)/)
})
