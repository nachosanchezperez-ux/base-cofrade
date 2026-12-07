import assert from 'node:assert/strict'
import test from 'node:test'
import nextConfig from '../next.config.mjs'
import { preservedAgendaEventPaths } from '../lib/agenda-preserved-event-paths.js'
import { preservedAgendaEventRedirects } from '../lib/agenda-preserved-redirects.js'
import { runIntegrityChecks } from '../lib/integrity/index.js'

// Las dos URL conservadas que daban 404 (certificador editorial, 07/12/2026).
const MARCHENA = '/agenda-cofrade/rosarios/marchena-madre-dios-merced-extraordinaria-2026'
const UTRERA = '/agenda-cofrade/rosarios/utrera-fatima-traslado-san-jose-2026'

test('cada redirección parte de una URL del manifiesto congelado, que no se retira', () => {
  const sources = preservedAgendaEventRedirects.map((rule) => rule.source)
  assert.equal(new Set(sources).size, sources.length)
  for (const { source, destination } of preservedAgendaEventRedirects) {
    assert.ok(preservedAgendaEventPaths.has(source), source)
    assert.notEqual(source, destination)
    assert.ok(destination.startsWith('/') && !destination.includes('#'), destination)
  }
  assert.ok(preservedAgendaEventPaths.has(MARCHENA))
  assert.ok(preservedAgendaEventPaths.has(UTRERA))
})

test('next.config sirve las redirecciones como permanentes', async () => {
  const rules = await nextConfig.redirects()
  for (const { source, destination } of preservedAgendaEventRedirects) {
    const rule = rules.find((item) => item.source === source)
    assert.ok(rule, source)
    assert.equal(rule.destination, destination)
    assert.equal(rule.permanent, true)
  }
})

function audit(parts) {
  return runIntegrityChecks({
    preservedPaths: [MARCHENA, UTRERA],
    preservedRedirects: preservedAgendaEventRedirects,
    municipalities: [{ id: 'marchena', province: 'Sevilla' }, { id: 'utrera', province: 'Sevilla' }],
    ...parts,
  }, { today: '2026-12-07', mode: 'full' }).issues.filter((issue) => issue.check === 'agenda.preserved-url-unresolved')
}

const marchena = { id: 'o1', slug: 'marchena-madre-dios-merced-extraordinaria-2026', outing_type: 'Procesión', character: 'extraordinary', status: 'published', municipality_id: 'marchena' }
const utrera = { id: 'o2', slug: 'utrera-fatima-traslado-san-jose-2026', outing_type: 'Traslado', character: 'ordinary', status: 'published', municipality_id: 'utrera' }
const fatima = { id: 'h', entity_type: 'brotherhood', slug: 'rosario-de-fatima-y-san-antonio-de-padua-de-utrera-utrera', status: 'published', name: 'Fátima de Utrera' }

test('integridad: una URL redirigida a un destino que resuelve ya no es incidencia', () => {
  assert.deepEqual(audit({ outings: [marchena, utrera], entities: [fatima] }), [])
})

test('integridad: si el destino deja de resolver, vuelve a avisar', () => {
  const issues = audit({ outings: [{ ...marchena, character: 'ordinary' }, utrera], entities: [{ ...fatima, status: 'draft' }] })
  assert.deepEqual(issues.map((issue) => issue.entityId).sort(), [MARCHENA, UTRERA].sort())
  assert.match(issues[0].reason, /Redirige a .* que tampoco resuelve/)
})

test('integridad: sin redirección, la URL rota se sigue marcando como antes', () => {
  const issues = runIntegrityChecks({
    preservedPaths: [UTRERA],
    outings: [utrera],
    municipalities: [{ id: 'utrera', province: 'Sevilla' }],
  }, { today: '2026-12-07', mode: 'full' }).issues.filter((issue) => issue.check === 'agenda.preserved-url-unresolved')
  assert.equal(issues.length, 1)
  assert.match(issues[0].reason, /tipo «Traslado»/)
})
