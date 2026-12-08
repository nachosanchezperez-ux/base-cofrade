// Tarjetas para compartir de la vista aplicación (07/12/2026).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sectionSocialImageConfig, sectionSocialImageMeta } from '../lib/section-social-copy.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('Bandas, Extraordinarias y Glorias se comparten con su propia imagen, sin heredarla a las fichas', () => {
  for (const [page, key] of [['app/bandas/page.js', 'bands'], ['app/extraordinarias/page.js', 'extraordinarias'], ['app/procesiones-de-gloria/page.js', 'glory']]) {
    assert.match(read(page), new RegExp(`sectionSocialImageMeta\\('${key}'\\)`), page)
    assert.ok(sectionSocialImageConfig(key).alt.startsWith('Hilo Cofrade'))
  }
  assert.deepEqual(sectionSocialImageMeta('bands'), { url: '/og/seccion/bands', width: 1200, height: 630, alt: sectionSocialImageConfig('bands').alt })
  const route = read('app/og/seccion/[clave]/route.js')
  assert.match(route, /new Set\(\['extraordinarias', 'bands', 'glory'\]\)/)
  // Fuera de /api/ (robots.txt lo bloquea) y sin opengraph-image.js en la sección.
  assert.doesNotMatch(read('app/robots.js'), /'\/og\/'/)
})

test('cada banda tiene su tarjeta: foto si la tiene, si no colores y escudo', () => {
  for (const kind of ['opengraph', 'twitter']) {
    assert.match(read(`app/bandas/[slug]/${kind}-image.js`), /renderBandSocialImage\(slug\)/)
  }
  const renderer = read('lib/band-social-image.js')
  assert.match(renderer, /band\?\.heroImagePath/)
  assert.match(renderer, /!photoSrc && logoSrc/)
})

test('la ficha de banda sin foto apunta a su tarjeta; con foto, a la foto', () => {
  const page = read('app/bandas/[slug]/page.js')
  assert.match(page, /url: `\/bandas\/\$\{slug\}\/opengraph-image`/)
  assert.match(page, /band\.heroImagePath\s*\?\s*\[\{ url: band\.heroImagePath/)
  // Sin colores publicados, el azul de Hilo (no el morado por defecto de la tabla).
  assert.doesNotMatch(read('lib/band-social-image.js'), /primaryColor/)
})
