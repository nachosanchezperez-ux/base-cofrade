import test from 'node:test'
import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { buildAssertion, readCredentials, searchWindow } from '../lib/search-console/auth.js'
import {
  buildMunicipalities, buildTrafficItems, daysUntil, lightFor, municipalityLight, normalizePagePath, searchPagesByPath, toComplete, toPromote,
} from '../lib/work-traffic-light.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const today = '2026-12-28'
const lora = { id: 'm1', name: 'Lora del Río', province: 'Sevilla' }
const ficha = (name, score, extra = {}) => ({
  id: name, entityType: 'brotherhood', name, score, gaps: [{ label: 'Relacionar Pasos' }],
  publicHref: `/hermandades/${name}`, nextActivityDate: null, municipality: lora, ...extra,
})

test('el color sale solo de la nota de la ficha, con los umbrales de Profundidad', () => {
  assert.deepEqual([44, 45, 64, 65].map((score) => lightFor(score)), ['red', 'amber', 'amber', 'green'])
})

test('Google va aparte: una ficha sólida sin apariciones sigue en verde y pasa a «Por difundir»', () => {
  const searchPages = searchPagesByPath([{ page: 'https://hilocofrade.es/hermandades/a', clicks: 1, impressions: 4, position: 3 }])
  const items = buildTrafficItems([ficha('a', 90), ficha('b', 90), ficha('c', 30)], { searchPages, today })
  const byName = Object.fromEntries(items.map((item) => [item.name, item]))
  assert.equal(byName.a.google, 'visible')
  assert.equal(byName.b.light, 'green')
  assert.equal(byName.b.google, 'hidden')
  assert.deepEqual(toPromote(items).map((item) => item.name), ['b'])
  assert.deepEqual(toComplete(items).map((item) => item.name), ['c'])
})

test('sin Search Console no se afirma que una ficha no aparezca', () => {
  const [item] = buildTrafficItems([ficha('a', 90)], { today })
  assert.equal(item.google, null)
  assert.equal(toPromote([item]).length, 0)
  assert.equal(buildMunicipalities([item])[0].visible, null)
})

test('primero lo que tiene un acto cerca y lo que Google ya enseña', () => {
  const searchPages = searchPagesByPath([{ page: 'https://hilocofrade.es/hermandades/google', clicks: 0, impressions: 9, position: 6 }])
  const items = buildTrafficItems([
    ficha('nada', 50), ficha('google', 50), ficha('acto', 50, { nextActivityDate: '2027-01-05' }), ficha('pasado', 50, { nextActivityDate: '2026-12-01' }),
  ], { searchPages, today })
  assert.deepEqual(items.map((item) => item.name), ['acto', 'google', 'nada', 'pasado'])
  assert.equal(daysUntil('2026-12-28', today), 0)
  assert.equal(daysUntil('2026-12-01', today), null)
})

test('las variantes de una URL se suman y la posición se pondera por impresiones', () => {
  assert.equal(normalizePagePath('https://www.hilocofrade.es/bandas/x/?a=1#b'), '/bandas/x')
  assert.equal(normalizePagePath('https://hilocofrade.es/'), '/')
  const page = searchPagesByPath([
    { page: 'https://hilocofrade.es/bandas/x', clicks: 1, impressions: 3, position: 2 },
    { page: 'https://hilocofrade.es/bandas/x/', clicks: 1, impressions: 1, position: 10 },
  ]).get('/bandas/x')
  assert.deepEqual(page, { clicks: 2, impressions: 4, position: 4 })
})

test('un municipio no se tiñe por una sola ficha', () => {
  assert.equal(municipalityLight({ total: 28, red: 4, green: 22 }), 'amber')
  assert.equal(municipalityLight({ total: 3, red: 1, green: 1 }), 'red')
  assert.equal(municipalityLight({ total: 4, red: 0, green: 2 }), 'green')
  const [group] = buildMunicipalities(buildTrafficItems([ficha('a', 90), ficha('b', 30), ficha('c', 90), ficha('d', 90)], { today }))
  assert.deepEqual([group.total, group.red, group.green, group.light, group.first.name], [4, 1, 3, 'amber', 'b'])
})

test('la firma para Google es válida, de solo lectura y caduca en diez minutos', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  const credentials = readCredentials({ GSC_CLIENT_EMAIL: 'x@y.iam.gserviceaccount.com', GSC_PRIVATE_KEY: pem.replace(/\n/g, '\\n') })
  const [header, claims, signature] = buildAssertion(credentials, 'https://oauth2.googleapis.com/token', 0).split('.')
  assert.ok(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(publicKey, signature, 'base64url'))
  const payload = JSON.parse(Buffer.from(claims, 'base64url'))
  assert.match(payload.scope, /webmasters\.readonly$/)
  assert.equal(payload.exp - payload.iat, 600)
  assert.equal(readCredentials({ GSC_CLIENT_EMAIL: 'x' }), null)
  assert.deepEqual(searchWindow(today, 90), { startDate: '2026-09-30', endDate: '2026-12-28' })
})

test('el Semáforo solo lee, exige sesión y reutiliza la nota de Profundidad', () => {
  const page = read('app/panel/(protected)/datos/semaforo/page.js')
  const loader = read('lib/panel/work-traffic-light.js')
  const client = read('lib/search-console/client.js')
  assert.match(page, /await requirePanelUser\(\)/)
  assert.match(loader, /loadEntityDepthItems/)
  assert.match(client, /^import 'server-only'/)
  for (const source of [page, loader, client]) assert.doesNotMatch(source, /\.(insert|update|upsert|delete)\(|'use server'|<form action=/)
  assert.doesNotMatch(client, /response\.text\(\)/)
  assert.match(read('app/panel/(protected)/datos/page.js'), /\/panel\/datos\/semaforo/)
})
