import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Los hábitos subidos guardan la ruta del almacenamiento (habitos/<hermandad>/<hábito>/<archivo>);
// el programa debe convertirla en URL pública antes de pintarla (09/12/2026).
test('programa: la imagen del hábito se resuelve a URL pública', () => {
  const loader = read('lib/supabase/holy-week-programme.js')
  assert.match(loader, /push\(\{ \.\.\.row, image_path: publicMediaPath\(supabase, row\.image_path\) \}\)/)
  assert.match(loader, /if \(!value \|\| value\.startsWith\('\/'\) \|\| \/\^https\?:\\\/\\\/\/i\.test\(value\)\) return value/)
  assert.match(loader, /getPublicUrl\(value\)\.data\.publicUrl/)
  // La clave de caché sube con cada cambio de forma (v8b → v9 con el cortejo visual).
  assert.match(loader, /programme-v(8b-habitos-url|9-cortejo-visual|10-cortejo-amor|11-cortejo-por-jornada|13-nazarenos|12-nazarenos|14-pestanas)/)
})
