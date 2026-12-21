import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function read(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

test('la Agenda consulta solo salidas tipificadas como rosario público', () => {
  const source = read('lib/supabase/rosary-outings.js')
  assert.match(source, /\.from\('outings'\)/)
  assert.match(source, /\.eq\('status', 'published'\)/)
  assert.match(source, /\.ilike\('outing_type', '%rosario%'\)/)
  assert.doesNotMatch(source, /\.ilike\('title', '%rosario%'\)/)
  assert.doesNotMatch(source, /\.ilike\('description', '%rosario%'\)/)
})

test('la clasificación pública distingue aurora, matutino y vespertino', () => {
  const source = read('lib/supabase/rosary-outings.js')
  assert.match(source, /Rosario de la Aurora/)
  assert.match(source, /Rosario matutino/)
  assert.match(source, /Rosario vespertino/)
  assert.doesNotMatch(source, /Rosario nocturno/)
})

test('Agenda expone rosarios como categoría, en sitemap y en fichas SEO propias', () => {
  const header = read('lib/site-navigation.js')
  const sitemap = read('app/sitemap.js')
  const directory = read('components/AgendaCofradeDirectoryV4.js')
  const detail = read('app/agenda-cofrade/rosarios/[slug]/page.js')

  assert.match(header, /label: 'Agenda'/)
  assert.match(header, /\/agenda-cofrade/)
  assert.match(sitemap, /getRosaryOutings/)
  assert.match(sitemap, /\/agenda-cofrade/)
  assert.match(directory, /\['rosaries', 'Rosarios públicos'\]/)
  // Desde HC-AGENDA-DIA-01 los tipos van en las pestañas del tablero del día.
  assert.match(read('components/AgendaDayBoard.js'), /data-category=\{value\}/)
  assert.match(directory, /<AgendaKindTabs options=\{categoryOptions\}/)
  assert.match(detail, /'@type': 'Event'/)
  assert.match(detail, /const \{ slug \} = await params/)
})
