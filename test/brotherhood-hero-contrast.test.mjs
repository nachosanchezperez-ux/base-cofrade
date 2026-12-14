import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  HERO_MIN_CONTRAST,
  contrastRatio,
  heroContrastStyle,
  heroPrimaryShares,
  mixWithBlack,
} from '../lib/brotherhood-hero-contrast.js'

const LABEL = [0xd5, 0xd7, 0xd9]
const WHITE = [255, 255, 255]
const rgb = (hex) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16))

// Colores principales reales de Hermandades publicadas sin foto de portada (14/12/2026).
const DARK = ['#111111', '#5B2C83', '#B01B32', '#234A78', '#1F5A3A', '#702239', '#2F5D91', '#0B2341']
const LIGHT = ['#D9C6A7', '#66B8D4', '#76ACDA', '#E0B632', '#E0B82D', '#6FAF78', '#5FA89A', '#FFFFFF']

test('las paletas oscuras conservan exactamente la cabecera actual (78 % y 58 %)', () => {
  for (const hex of DARK) assert.deepEqual(heroPrimaryShares(hex), { start: 78, end: 58 }, hex)
})

test('las paletas claras alcanzan 4,5:1 con la etiqueta gris y con el blanco', () => {
  for (const hex of LIGHT) {
    const { start, end } = heroPrimaryShares(hex)
    assert.ok(start < 78, `${hex} debería oscurecerse`)
    assert.ok(end <= start, hex)
    const background = mixWithBlack(rgb(hex), start)
    assert.ok(contrastRatio(LABEL, background) >= HERO_MIN_CONTRAST, `${hex}: etiqueta ${contrastRatio(LABEL, background)}`)
    assert.ok(contrastRatio(WHITE, background) >= HERO_MIN_CONTRAST, `${hex}: blanco ${contrastRatio(WHITE, background)}`)
  }
})

test('Prendimiento de Dos Hermanas: de 1,9:1 a 4,5:1 o más', () => {
  const before = contrastRatio(LABEL, mixWithBlack(rgb('#D9C6A7'), 78))
  assert.ok(before < 2, `antes ${before}`)
  const { start } = heroPrimaryShares('#D9C6A7')
  assert.ok(contrastRatio(LABEL, mixWithBlack(rgb('#D9C6A7'), start)) >= 4.5)
})

test('sin color válido usa los valores por defecto', () => {
  assert.deepEqual(heroPrimaryShares(''), { start: 78, end: 58 })
  assert.deepEqual(heroPrimaryShares('azul'), { start: 78, end: 58 })
  assert.deepEqual(heroContrastStyle('#111111'), { '--hero-primary-share': '78%', '--hero-primary-share-end': '58%' })
})

test('la cabecera sin foto lee las proporciones con los valores actuales por defecto', () => {
  const css = readFileSync(new URL('../components/BrotherhoodProgramHeroCorporate.module.css', import.meta.url), 'utf8')
  assert.match(css, /var\(--hero-primary-share, 78%\)/)
  assert.match(css, /var\(--hero-primary-share-end, 58%\)/)
  const page = readFileSync(new URL('../app/hermandades/[slug]/page.js', import.meta.url), 'utf8')
  assert.match(page, /\.\.\.heroContrastStyle\(h\.colores\?\.primario/)
})
