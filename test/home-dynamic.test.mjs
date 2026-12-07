import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { homeReleaseCards, latestMusicChanges } from '../lib/home-dynamic.js'

test('cambios musicales: los más recientes primero y en filas legibles', () => {
  const rows = latestMusicChanges([
    { id: 'a', brotherhoodName: 'La Paz', newBandName: 'Banda A', updatedAt: '2026-11-01T10:00:00Z', stepName: 'Paso de palio', previousBandName: 'Banda X' },
    { id: 'b', brotherhoodName: 'El Sol', newBandDisplayName: 'Banda B', updatedAt: '2026-12-01T10:00:00Z', position: 'Cruz de guía' },
    { id: 'c', brotherhoodName: '', newBandName: 'Sin hermandad' },
  ], 4)
  assert.deepEqual(rows.map((row) => row.id), ['b', 'a'])
  assert.equal(rows[0].where, 'Cruz de guía')
  assert.equal(latestMusicChanges([{ id: 'd', brotherhoodName: 'X', newBandName: 'Y', day: 'Lunes Santo', stepName: 'Paso largo' }])[0].where, 'Lunes Santo')
  assert.equal(rows[1].previous, 'Banda X')
})

test('estrenos: el año manda, después lo último publicado; máximo dos por Hermandad', () => {
  const cards = homeReleaseCards([
    { id: '1', title: 'Uno', year: 2026, createdAt: '2026-12-07', brotherhoodSlug: 'a' },
    { id: '2', title: 'Dos', year: 2027, createdAt: '2026-12-01', brotherhoodSlug: 'a' },
    { id: '3', title: 'Tres', year: 2027, createdAt: '2026-12-05', brotherhoodSlug: 'a' },
    { id: '4', title: 'Cuatro', year: 2027, createdAt: '2026-12-02', brotherhoodSlug: 'a' },
    { id: '5', title: 'Cinco', year: 2027, createdAt: '2026-11-01', brotherhoodSlug: 'b', photo: { src: '/f.jpg' } },
    { id: '6', title: 'Sin ficha', year: 2027, brotherhoodSlug: '' },
  ])
  assert.deepEqual(cards.map((card) => card.id), ['3', '4', '5'])
  assert.equal(cards[0].href, '/hermandades/a#estrenos-recientes')
  assert.equal(cards[2].photo.src, '/f.jpg')
  assert.equal(cards[0].photo, null)
})

test('la portada da prioridad a lo diario: Hoy, Próximos actos, Igualás, Cambios musicales y Estrenos', () => {
  const page = readFileSync(new URL('../components/HomePageV2.js', import.meta.url), 'utf8')
  const order = ['<HomeHero', '<HomeAgendaNow', '<HomeAgendaTypes', '<HomeCrewCalls', '<HomeMusicChanges', '<HomeReleases', '<HomeSeason2027', '<HomeUpdatesLink', '<HomeMarchOfDay', '<HomeDiscover']
  const positions = order.map((tag) => page.indexOf(tag))
  assert.ok(positions.every((position) => position > 0), positions.join(','))
  assert.deepEqual([...positions].sort((a, b) => a - b), positions)
  // La tarjeta de la temporada ya no va dentro de la cabecera.
  assert.match(page, /showSeason=\{false\}/)
})

test('próximos actos pesa menos en el móvil: besamanos y programa conjunto con sus primeras filas y enlace al resto', () => {
  const component = readFileSync(new URL('../components/HomeAgendaTypes.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../components/HomeAgendaTypes.module.css', import.meta.url), 'utf8')
  assert.match(component, /const MOBILE_KISSING_ROWS = 4/)
  assert.match(component, /besamanos más →/)
  assert.match(component, /bandas más →/)
  assert.match(component, /const MOBILE_OUTING_ROWS = 4/)
  assert.match(css, /@media \(max-width: 767px\) \{\s*\.kissing li\[data-extra\],\s*\.concert \[data-extra\],\s*\.gridBody li\[data-extra\] \{ display: none !important; \}/)
})
