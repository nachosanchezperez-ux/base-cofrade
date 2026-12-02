import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { contributeHref, contributionPrefill } from '../lib/contributions/prefill.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('el enlace de la ficha lleva ruta, nombre y tipo', () => {
  assert.equal(
    contributeHref({ path: '/hermandades/el-baratillo', name: 'El Baratillo' }),
    '/colabora?ficha=%2Fhermandades%2Fel-baratillo&nombre=El+Baratillo#aportacion',
  )
  assert.match(contributeHref({ path: '/bandas/tres-caidas', name: 'Tres Caídas', type: 'new_record' }), /tipo=new_record/)
})

test('rutas que no son de ficha van a /colabora sin parámetros', () => {
  assert.equal(contributeHref({ path: 'https://otra-web.es/x' }), '/colabora')
  assert.equal(contributeHref({ path: '/panel/hermandades' }), '/colabora')
  assert.equal(contributeHref({ path: '//evil.example/hermandades/x' }), '/colabora')
})

test('el formulario se rellena solo con datos válidos', () => {
  const prefill = contributionPrefill({ ficha: '/hermandades/el-baratillo', nombre: 'El Baratillo', tipo: 'new_record' })
  assert.deepEqual(prefill, {
    type: 'new_record',
    pageUrl: 'https://hilocofrade.es/hermandades/el-baratillo',
    subject: 'El Baratillo',
    title: 'Información nueva sobre El Baratillo',
  })
  assert.equal(contributionPrefill({ ficha: '/hermandades/el-baratillo' }).title, 'Corrección en esta ficha')
  assert.equal(contributionPrefill({ ficha: '/hermandades/el-baratillo', tipo: 'media' }).type, 'correction')
  assert.equal(contributionPrefill({ ficha: 'https://otra-web.es/' }), null)
  assert.equal(contributionPrefill({}), null)
  assert.equal(contributionPrefill({ ficha: '/hermandades/x', nombre: '<script>alert(1)</script>' }).subject, 'scriptalert(1)/script')
})

test('fichas de Hermandad y Banda cierran con «Aporta o corrige»; el enlace no se rastrea', () => {
  assert.match(read('app/hermandades/[slug]/page.js'), /<ContributeToEntity path=\{`\/hermandades\/\$\{h\.slug\}`\}/)
  assert.match(read('app/bandas/[slug]/page.js'), /<ContributeToEntity path=\{`\/bandas\/\$\{band\.slug\}`\}/)
  const component = read('components/ContributeToEntity.js')
  assert.match(component, /contributionReadiness\(\)\.enabled/)
  assert.equal((component.match(/rel="nofollow"/g) || []).length, 2)
})

test('/colabora lee la ficha y rellena tipo, título y URL', () => {
  const page = read('app/colabora/page.js')
  assert.match(page, /contributionPrefill\(await searchParams\)/)
  const form = read('app/colabora/ContributionForm.js')
  assert.match(form, /useState\(prefill\?\.type \|\| 'correction'\)/)
  assert.match(form, /defaultValue=\{prefill\?\.title \|\| undefined\}/)
  assert.match(form, /defaultValue=\{prefill\?\.pageUrl \|\| undefined\}/)
})
