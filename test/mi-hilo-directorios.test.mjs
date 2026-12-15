import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('estrella de seguir en los directorios, fuera del enlace de la tarjeta', () => {
  const index = read('components/BrotherhoodPublicIndex.js')
  // Después del </Link>: un botón nunca va dentro de un enlace.
  assert.match(index, /<\/Link>[\s\S]*<FollowBrotherhoodStar slug=\{item\.slug\}/)
  assert.match(index, /<FollowMunicipalityPill slug=\{group\.slug\}/)
  const relational = read('components/RelationalEntityDirectory.js')
  assert.match(relational, /\{card\}\s*<span className=\{enhancementStyles\.followCorner\}>\s*<FollowBandStar/)
})

test('la estrella usa los mismos almacenes y eventos que las fichas', () => {
  const star = read('components/FollowStar.js')
  assert.match(star, /useFollowedBrotherhoods\(\)/)
  assert.match(star, /useFollowedBands\(\)/)
  assert.match(star, /useFollowedMunicipalities\(\)/)
  assert.match(star, /aria-pressed=\{active\}/)
  assert.match(star, /event\.preventDefault\(\)/)
  // 32 px: objetivo táctil suficiente.
  assert.match(read('components/FollowStar.module.css'), /width: 32px;\s*height: 32px;/)
})

test('Mi Hilo: los enlaces del calendario llegan a 32 px de alto', () => {
  assert.match(read('components/MiHilo.module.css'), /\.subscribe a \{[^}]*min-height: 32px;/)
})

test('las rutas de besamanos (Inmaculada y Esperanza) permiten seguir la hermandad sin salir', () => {
  const route = read('components/InmaculadaRoute.js')
  assert.match(route, /<FollowBrotherhoodStar slug=\{brotherhoodSlugFromHref\(stop\.brotherhoodHref\)\}/)
  assert.match(route, /placement="ruta_besamanos" variant="inline"/)
  // Solo con enlace a /hermandades/…: sin enlace no hay slug y no se pinta la estrella.
  const star = read('components/FollowStar.js')
  assert.match(star, /if \(!slug\) return null/)
  assert.match(star, /variant === 'inline' \? styles\.inline/)
  assert.match(read('components/FollowStar.module.css'), /\.inline \{[^}]*width: 32px;\s*height: 32px;/)
})
