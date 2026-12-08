// Archivo de salidas en modo aplicación (08/12/2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('la ficha por capítulos usa el archivo compacto, sin el bloque oscuro ni la inicial decorativa', () => {
  const page = read('app/hermandades/[slug]/page.js')
  assert.match(page, /outings: <BrotherhoodOutingsArchive outings=\{featuredOutingDetail \? listedOutings : h\.salidas\} \/>/)
  const archive = read('components/BrotherhoodOutingsArchive.js')
  assert.doesNotMatch(archive, /BrotherhoodOutingImage|imageFallback/)
  // Sin foto no hay hueco.
  assert.match(archive, /const photo = outing\.imagen\?\.src \? outing\.imagen : null/)
  // La ficha clásica (lectura) conserva su sección.
  assert.match(page, /const outingsSection = \(<>\s*<BrotherhoodOutingsSection outings=\{h\.salidas\} \/>/)
})

test('el archivo no usa el ancla #salidas (estilos oscuros de la ficha clásica)', () => {
  assert.doesNotMatch(read('components/BrotherhoodOutingsArchive.js'), /id="salidas"/)
})
