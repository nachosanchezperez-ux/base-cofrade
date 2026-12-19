import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Portada (18/12/2026): las salidas procesionales se deslizan en horizontal,
// como los rosarios, en lugar de apilarse una tarjeta por día.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

test('las salidas de la portada van en un carrusel, un día por diapositiva', () => {
  const types = read('components/HomeAgendaTypes.js')
  assert.match(types, /<ul className=\{`\$\{styles\.rail\} \$\{styles\.outingRail\}`\}>/)
  assert.match(types, /<li key=\{day\.date\} data-mode=\{day\.mode\}>/)
  assert.match(types, /day\.mode === 'card' \? <OutingCard day=\{day\} card=\{day\.cards\[0\]\} \/> : <OutingGrid day=\{day\} \/>/)
})

test('el cuadro de un día con varias salidas es más ancho y un solo día ocupa todo', () => {
  const css = read('components/HomeAgendaTypes.module.css')
  assert.match(css, /\.outingRail > li\[data-mode='grid'\] \{ flex-basis: min\(92%, 380px\); \}/)
  assert.match(css, /\.outingRail > li:only-child \{ flex-basis: 100%; \}/)
})
