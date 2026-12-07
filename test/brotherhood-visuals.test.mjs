import test from 'node:test'
import assert from 'node:assert/strict'
import { updatesWithTargetPhotos } from '../lib/brotherhood-visuals.js'

const media = new Map([
  ['img-1', { path: '/fotos/virgen.jpg', alt: '', credit: 'Fotografía · Autor' }],
  ['herm-1', { path: '/fotos/hermandad.jpg' }],
])
const targets = [{ id: 'img-1', nombre: 'María Santísima de la Paz' }]

test('Novedad sin foto propia: la de su imagen, rotulada y con crédito limpio', () => {
  const [update] = updatesWithTargetPhotos([{ id: 'u1', titulo: 'Restauración', objetivoId: 'img-1', imagen: null }], media, targets)
  assert.equal(update.imagen.src, '/fotos/virgen.jpg')
  assert.equal(update.imagen.enFoto, 'María Santísima de la Paz')
  assert.equal(update.imagen.credito, 'Autor')
  assert.match(update.imagen.alt, /María Santísima de la Paz/)
})

test('Su foto propia manda y nada se inventa sin pieza con foto', () => {
  const own = { id: 'u2', objetivoId: 'img-1', imagen: { src: '/fotos/pieza.jpg' } }
  const [kept, none, brotherhood] = updatesWithTargetPhotos([
    own,
    { id: 'u3', objetivoId: 'img-sin-foto', imagen: null },
    { id: 'u4', objetivoId: 'herm-1', imagen: null },
  ], media, targets)
  assert.equal(kept, own)
  assert.equal(none.imagen, null)
  // La Hermandad no es una pieza: su portada no ilustra una novedad.
  assert.equal(brotherhood.imagen, null)
})
