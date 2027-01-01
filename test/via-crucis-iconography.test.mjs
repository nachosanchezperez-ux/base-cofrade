import test from 'node:test'
import assert from 'node:assert/strict'
import { councilViaCrucisEditions, councilIconographyStats } from '../lib/via-crucis-consejo.js'

const byYear = (year) => councilViaCrucisEditions.find((edition) => edition.year === year)

test('el Descendimiento (1996) cuenta como crucificado y el Baratillo (1985) como otra escena', () => {
  assert.equal(byYear(1996).iconography, 'crucificado')
  assert.equal(byYear(1985).iconography, 'otros')
})

test('el recuento de crucificados sigue en 18 de 50 ediciones', () => {
  const crucificados = councilIconographyStats.find((kind) => kind.key === 'crucificado')
  assert.equal(crucificados.count, 18)
  assert.equal(councilViaCrucisEditions.length, 50)
})
