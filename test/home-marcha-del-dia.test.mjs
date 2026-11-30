// Portada v2 (paso 5, 30/11/2026): la marcha del día, protagonista y ligera.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('la marcha del día tiene bloque propio antes de «Descubre» y no se repite dentro', () => {
  const home = read('components/HomePageV2.js')
  assert.ok(home.indexOf('<HomeMarchOfDay') < home.indexOf('<HomeDiscover'))
  assert.match(home, /content=\{todayContent \? \{ \.\.\.todayContent, march: null \} : todayContent\}/)
})

test('el reproductor externo solo se carga al pulsar (fachada) y el botón tiene nombre', () => {
  const player = read('components/HomeMarchPlayer.js')
  assert.match(player, /variant === 'hero'/)
  assert.match(player, /aria-label=\{`Escuchar \$\{title\}`\}/)
  const heroBranch = player.slice(player.indexOf("if (!isPlaying && variant === 'hero')"), player.indexOf('if (!isPlaying) {'))
  assert.doesNotMatch(heroBranch, /iframe/)
  const block = read('components/HomeMarchOfDay.js')
  assert.doesNotMatch(block, /'use client'/)
  assert.doesNotMatch(block, /<iframe/)
})

test('enlaza la ficha de la marcha, su autor, la banda y Crucetas', () => {
  const model = read('lib/supabase/home-v2.js')
  assert.match(model, /href: entity\.slug \? `\/marchas\/\$\{entity\.slug\}` : ''/)
  assert.match(model, /composerHref: composer\?\.slug/)
  const block = read('components/HomeMarchOfDay.js')
  assert.match(block, /Ficha de la marcha/)
  assert.match(block, /march\.composerHref/)
  assert.match(block, /march\.bandHref/)
  assert.match(block, /href="\/crucetas-musicales"/)
})
