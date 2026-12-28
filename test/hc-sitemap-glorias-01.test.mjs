import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { gloryOutingsWithOwnPage } from '../lib/glory-sitemap-policy.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const today = '2026-12-28'
const row = (id, brotherhood, date, type = 'Procesión de Gloria') => ({ id, brotherhood_entity_id: brotherhood, outing_type: type, outing_date: date, event_status: 'announced' })
const kept = (rows, types, outings = rows) => gloryOutingsWithOwnPage(
  outings.map(({ id }) => ({ id })),
  { rows, brotherhoods: Object.entries(types).map(([entity_id, brotherhood_types]) => ({ entity_id, brotherhood_types })), today }
).map(({ id }) => id)

test('la última procesión que destaca la ficha sale del sitemap y las anteriores siguen', () => {
  assert.deepEqual(kept([row('2025', 'a', '2025-09-08'), row('2026', 'a', '2026-09-08')], { a: ['Gloria'] }), ['2025'])
})

test('si hay una salida próxima, es esa la que redirige', () => {
  assert.deepEqual(kept([row('pasada', 'a', '2026-09-08'), row('proxima', 'a', '2027-05-30')], { a: ['Gloria'] }), ['pasada'])
})

test('un rosario posterior ocupa el lugar destacado y la procesión conserva su página', () => {
  const rows = [row('procesion', 'a', '2026-09-08'), row('rosario', 'a', '2026-10-07', 'Rosario vespertino')]
  assert.deepEqual(kept(rows, { a: ['Gloria'] }, [rows[0]]), ['procesion'])
})

test('en una Hermandad de Penitencia solo redirige lo que está por venir', () => {
  assert.deepEqual(kept([row('pasada', 'a', '2026-09-08')], { a: ['Penitencia', 'Gloria'] }), ['pasada'])
  assert.deepEqual(kept([row('proxima', 'a', '2027-05-30')], { a: ['Penitencia'] }), [])
})

test('sin Hermandad resuelta, la procesión no se retira', () => {
  assert.deepEqual(kept([row('suelta', null, '2026-09-08')], {}), ['suelta'])
})

test('el sitemap y la página usan la misma regla de salida destacada', () => {
  assert.match(read('app/sitemap.js'), /getGloryOutingsWithOwnPage\(await getGloryDirectory\(strict\)\)/)
  assert.match(read('lib/glory-sitemap-policy.js'), /brotherhoodFichaFeaturedOuting/)
  assert.match(read('app/procesiones-de-gloria/[slug]/page.js'), /brotherhoodFichaFeaturedOuting/)
})
