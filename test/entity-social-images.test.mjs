import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { entitySocialImages } from '../lib/seo.js'

test('usa la foto de portada cuando la ficha la tiene', () => {
  assert.deepEqual(
    entitySocialImages({ coverPath: 'https://cdn.example/foto.jpg', coverAlt: 'Foto', brotherhoodSlug: 'san-benito' }),
    [{ url: 'https://cdn.example/foto.jpg', alt: 'Foto' }],
  )
})

test('sin portada, usa la tarjeta de su Hermandad', () => {
  const [image] = entitySocialImages({ brotherhoodSlug: 'hermandad-de-los-panaderos', brotherhoodName: 'Los Panaderos' })
  assert.equal(image.url, '/hermandades/hermandad-de-los-panaderos/opengraph-image')
  assert.equal(image.width, 1200)
  assert.equal(image.height, 630)
  assert.equal(image.alt, 'Los Panaderos · Hilo Cofrade')
})

test('sin portada ni Hermandad, usa la tarjeta general de Hilo Cofrade', () => {
  const [image] = entitySocialImages({})
  assert.equal(image.url, '/opengraph-image')
})

test('las fichas de Imagen y Paso siempre declaran imagen social y tarjeta grande', () => {
  for (const file of ['app/imagenes/[slug]/page.js', 'app/pasos/[slug]/page.js']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.match(source, /entitySocialImages\(/, file)
    assert.match(source, /images: socialImage,/, file)
    assert.match(source, /card: 'summary_large_image'/, file)
    assert.doesNotMatch(source, /\.\.\.\(socialImage \?/, file)
  }
})
