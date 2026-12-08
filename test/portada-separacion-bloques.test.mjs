import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Portada (08/12/2026): en móvil, todos los bloques llevan el mismo aire y la
// misma línea fina entre sí, fijados desde el contenedor.
const css = readFileSync(new URL('../app/home.module.css', import.meta.url), 'utf8')

test('la portada iguala la separación entre bloques en móvil', () => {
  const mobile = css.slice(css.lastIndexOf('@media (max-width: 899px)'))
  assert.match(mobile, /\.home > \* \+ \* \{\s*padding-top: 28px !important;/)
  assert.match(mobile, /\.home > \* \+ \*:not\(:last-child\) \{\s*padding-bottom: 28px !important;/)
  assert.match(mobile, /\.home > \* \+ \* \+ \* \{\s*border-top: 1px solid var\(--home-line, #e3e9ef\) !important;/)
})
