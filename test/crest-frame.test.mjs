import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { frameFor, inkBox } from '../lib/crest-frame.js'

function pixels(width, height, painted) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      if (painted(x, y)) { data[i] = 120; data[i + 1] = 20; data[i + 2] = 40; data[i + 3] = 255 }
    }
  }
  return data
}

test('mide el dibujo sin márgenes transparentes', () => {
  const box = inkBox(pixels(10, 10, (x, y) => x >= 2 && x <= 5 && y >= 1 && y <= 8), 10, 10)
  assert.deepEqual(box, { x: 0.2, y: 0.1, w: 0.4, h: 0.8 })
})

test('un fondo blanco opaco no cuenta como dibujo', () => {
  const data = pixels(4, 4, () => false)
  for (let i = 0; i < data.length; i += 4) { data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255 }
  const at = (1 * 4 + 1) * 4
  data[at] = 10; data[at + 1] = 10; data[at + 2] = 10
  assert.deepEqual(inkBox(data, 4, 4), { x: 0.25, y: 0.25, w: 0.25, h: 0.25 })
  assert.equal(inkBox(pixels(4, 4, () => false), 4, 4), null)
})

test('escudos con distintas proporciones y márgenes acaban a la misma medida', () => {
  // Vertical con márgenes (como San Gonzalo) y horizontal (como la O).
  const tall = frameFor({ naturalWidth: 96, naturalHeight: 144, ink: { x: 0.2, y: 0.005, w: 0.6, h: 0.99 }, box: 40 })
  const wide = frameFor({ naturalWidth: 96, naturalHeight: 80, ink: { x: 0.06, y: 0.02, w: 0.88, h: 0.95 }, box: 40 })
  const small = frameFor({ naturalWidth: 96, naturalHeight: 96, ink: { x: 0.18, y: 0.08, w: 0.64, h: 0.84 }, box: 40 })
  const tallInkH = 144 * 0.99 * (tall.height / 144)
  const wideInkW = 96 * 0.88 * (wide.width / 96)
  const smallInkH = 96 * 0.84 * (small.height / 96)
  for (const value of [tallInkH, wideInkW, smallInkH]) assert.ok(Math.abs(value - 40) < 1e-9)
  // Centrado: el dibujo empieza donde deja el mismo hueco a cada lado.
  const tallInkW = 96 * 0.6 * (tall.width / 96)
  assert.ok(Math.abs(tall.left + 96 * 0.2 * (tall.width / 96) - (40 - tallInkW) / 2) < 1e-9)
})

test('el programa de mano usa el escudo encuadrado para hermandades y bandas', () => {
  const component = readFileSync(new URL('../components/HolyWeekProgramme.js', import.meta.url), 'utf8')
  const shell = readFileSync(new URL('../app/semana-santa-sevilla-2027/ProgrammeShell.js', import.meta.url), 'utf8')
  assert.match(component, /<FramedCrest src=\{item\.crestPath\}/)
  assert.match(component, /<FramedCrest src=\{band\.logoPath\}/)
  assert.match(shell, /<FramedCrest src=\{band\.logoPath\}/)
})
