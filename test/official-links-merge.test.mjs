import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { mergeOfficialLinks } from '../lib/official-links.js'

const instagram = { id: 'l1', platform: 'instagram', url: 'https://instagram.com/hermandad', label: 'Instagram' }
const facebook = { id: 'l2', platform: 'facebook', url: 'https://facebook.com/hermandad', label: 'Facebook' }

test('sin enlaces en la tabla, las columnas antiguas siguen saliendo (web primero)', () => {
  const links = mergeOfficialLinks([], { websiteUrl: 'https://hermandad.es', instagramUrl: 'https://instagram.com/h' })
  assert.deepEqual(links.map((link) => link.platform), ['website', 'instagram'])
})

test('con redes en la tabla, la web antigua ya no se pierde', () => {
  const links = mergeOfficialLinks([facebook], { websiteUrl: 'https://hermandad.es' })
  assert.deepEqual(links.map((link) => link.platform), ['website', 'facebook'])
  assert.equal(links[0].url, 'https://hermandad.es')
})

test('la tabla manda: no se duplica una plataforma ni una URL ya presentes', () => {
  const links = mergeOfficialLinks([instagram], {
    websiteUrl: null,
    instagramUrl: 'https://instagram.com/otra-cuenta',
  })
  assert.deepEqual(links, [instagram])

  const sameUrl = mergeOfficialLinks(
    [{ id: 'w', platform: 'web', url: 'https://hermandad.es/', label: 'Web' }],
    { websiteUrl: 'https://Hermandad.es' },
  )
  assert.equal(sameUrl.length, 1)
})

test('entradas vacías o sin URL no rompen ni se pintan', () => {
  assert.deepEqual(mergeOfficialLinks(undefined, {}), [])
  assert.deepEqual(mergeOfficialLinks([{ id: 'x', platform: 'x', url: '' }]), [])
})

test('la ficha de Hermandad usa la fusión, no el respaldo «todo o nada»', () => {
  const source = readFileSync(new URL('../lib/supabase/brotherhoods.js', import.meta.url), 'utf8')
  assert.match(source, /enlacesOficiales: mergeOfficialLinks\(remote\.socialLinks/)
  assert.doesNotMatch(source, /remote\.socialLinks\?\.length\s*\?\s*remote\.socialLinks/)
})
