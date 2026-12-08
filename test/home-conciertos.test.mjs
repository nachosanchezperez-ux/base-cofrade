import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bandSlugs, buildHomeAgendaTypes, withBandLogos } from '../lib/home-agenda-types.js'

const concert = {
  id: 'c1', key: 'concerts:c1', category: 'concerts', categoryLabel: 'Concierto', title: 'Concierto solidario',
  date: '2026-12-12', startTime: '18:00', isUpcoming: true, municipality: 'Sevilla', place: 'Colegio Claret',
  bands: [
    { name: 'Banda invitada', href: '/bandas/invitada', slug: 'invitada', logoPath: '' },
    { name: 'Sangre de San Benito', href: '/bandas/sangre-de-san-benito', slug: 'sangre-de-san-benito', logoPath: '/logo.png', isPrimary: true },
  ],
}

test('los conciertos de la portada llevan la banda principal y su logo', () => {
  const types = buildHomeAgendaTypes({ items: [concert], today: '2026-12-06', now: new Date('2026-12-06T19:00:00Z') })
  assert.deepEqual(types.concerts[0].bands.map((band) => [band.name, band.logoPath]), [['Sangre de San Benito', '/logo.png']])
  assert.ok(bandSlugs(types).includes('sangre-de-san-benito'))
  const withLogos = withBandLogos(types, { 'sangre-de-san-benito': { logoPath: '/logo-hd.png', background: '#123' } })
  assert.equal(withLogos.concerts[0].bands[0].logoPath, '/logo-hd.png')
  assert.equal(withLogos.concerts[0].bands[0].logoBackground, '#123')
  const component = readFileSync(new URL('../components/HomeAgendaTypes.js', import.meta.url), 'utf8')
  assert.match(component, /className=\{styles\.concertLogo\}/)
  assert.match(component, /className=\{`\$\{styles\.blockHead\} \$\{styles\.concertsHead\}`\}/)
})
