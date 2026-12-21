// Las vistas de los directorios de imágenes y pasos que se acercan a las 1.000
// filas de PostgREST (948 y 875 el 21/12/2026) se leen por páginas con un
// desempate estable; si no, al superarlas se perderían filas sin error.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../lib/supabase/directories.js', import.meta.url), 'utf8')

test('directorios: cada vista o tabla grande se lee con selectAllRows y su desempate', () => {
  const expected = [
    ["image_brotherhood_history", 'relation_id'],
    ["image_authorship_details", null],
    ["step_brotherhood_history", 'relation_id'],
    ["step_image_history", 'relation_id'],
  ]
  for (const [view, tieBreaker] of expected) {
    const pattern = tieBreaker
      ? new RegExp(`selectAllRows\\(\\(\\) => supabase\\.from\\('${view}'\\)\\.select\\('\\*'\\), \\{ tieBreaker: '${tieBreaker}' \\}\\)`)
      : new RegExp(`selectAllRows\\(\\(\\) => supabase\\.from\\('${view}'\\)\\.select\\('\\*'\\)\\)`)
    assert.match(source, pattern, view)
  }
  // step_phase_details (187 filas) no tiene clave única por fila: se deja sin paginar hasta que la tenga.
  assert.match(source, /selectAllRows\(\(\) => supabase\.from\('entities'\)\.select\([^)]+\)\.eq\('entity_type', 'step'\)[^\n]*\.order\('name'\)\)/)
})

test('directorios: ninguna lectura de esas vistas queda sin paginar', () => {
  for (const view of ['image_brotherhood_history', 'image_authorship_details', 'step_brotherhood_history', 'step_image_history']) {
    const bare = new RegExp(`(?<!selectAllRows\\(\\(\\) => )supabase\\.from\\('${view}'\\)`)
    assert.doesNotMatch(source, bare, view)
  }
})
