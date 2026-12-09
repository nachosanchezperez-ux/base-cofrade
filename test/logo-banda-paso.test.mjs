import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// 08/12/2026 (Nacho): en el paso del cortejo de la ficha («Lo acompaña»), el
// logo de la banda en lugar de la nota ♪; la nota solo si la banda no tiene logo.
test('el acompañamiento trae el logo de la banda', () => {
  const loader = read('lib/supabase/brotherhoods.js')
  assert.match(loader, /\.from\('bands'\)\s*\.select\('entity_id, band_type, logo_path, logo_background_color'\)/)
  assert.match(loader, /bandaLogo: band\.logo_path \|\| ''/)
  assert.match(loader, /bandaLogoFondo: band\.logo_background_color \|\| ''/)
})

test('el paso pinta el logo de la banda y deja la nota solo sin logo', () => {
  const component = read('components/BrotherhoodChapterProcession.js')
  assert.match(component, /function BandLogo\(\{ item \}\)/)
  assert.match(component, /if \(!item\.bandaLogo\) return <span className=\{styles\.musicIcon\} aria-hidden="true">♪<\/span>/)
  // Con logo, cada banda en su línea con su logo delante.
  assert.match(component, /items\.some\(\(item\) => item\.bandaLogo\)/)
  assert.match(component, /<BandLogo item=\{item\} \/>\s*<BandLink item=\{item\} \/>/)
  assert.match(component, /^import Image from 'next\/image'$/m)
})
