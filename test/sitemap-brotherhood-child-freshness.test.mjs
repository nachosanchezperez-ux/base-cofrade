import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { freshestUpdatedAt, latestChildUpdates } from '../lib/sitemap-child-freshness.js'

const now = Date.parse('2026-11-29T21:00:00Z')

test('la fecha más reciente de los hijos, por Hermandad', () => {
  const latest = latestChildUpdates([
    { brotherhoodId: 'a', updatedAt: '2026-11-20T10:00:00Z' },
    { brotherhoodId: 'a', updatedAt: '2026-11-24T15:48:53Z' },
    { brotherhoodId: 'b', updatedAt: '2026-11-01T00:00:00Z' },
  ], { now })
  assert.equal(latest.get('a'), '2026-11-24T15:48:53.000Z')
  assert.equal(latest.get('b'), '2026-11-01T00:00:00.000Z')
})

test('sin Hermandad, sin fecha válida o con fecha futura, no cuenta', () => {
  const latest = latestChildUpdates([
    { brotherhoodId: null, updatedAt: '2026-11-24T00:00:00Z' },
    { brotherhoodId: 'a', updatedAt: 'no es fecha' },
    { brotherhoodId: 'a', updatedAt: '2027-03-19T00:00:00Z' },
  ], { now })
  assert.equal(latest.size, 0)
})

test('la ficha toma la fecha del hijo solo si es más reciente', () => {
  assert.equal(freshestUpdatedAt('2026-11-10T00:00:00Z', '2026-11-24T15:48:53.000Z'), '2026-11-24T15:48:53.000Z')
  assert.equal(freshestUpdatedAt('2026-11-28T10:45:22Z', '2026-11-24T00:00:00.000Z'), '2026-11-28T10:45:22Z')
  assert.equal(freshestUpdatedAt('2026-11-28T10:45:22Z', undefined), '2026-11-28T10:45:22Z')
  assert.equal(freshestUpdatedAt(null, '2026-11-24T00:00:00.000Z'), '2026-11-24T00:00:00.000Z')
  assert.equal(freshestUpdatedAt(null, undefined), null)
})

test('el sitemap aplica la fecha de cultos, salidas e igualás publicadas solo a las Hermandades', () => {
  const source = readFileSync(new URL('../lib/supabase/public-indexability.js', import.meta.url), 'utf8')
  assert.match(source, /from\('cult_occurrences'\)[\s\S]*?\.eq\('status', 'published'\)/)
  assert.match(source, /from\('outings'\)\s*\.select\('id, brotherhood_entity_id, updated_at'\)/)
  assert.match(source, /publishedEventIds\.has\(item\.entity_id\)/)
  assert.match(source, /item\.entity_type === 'brotherhood'\s*\?\s*freshestUpdatedAt\(item\.updated_at, childUpdatedAt\.get\(item\.id\)\)/)
})
