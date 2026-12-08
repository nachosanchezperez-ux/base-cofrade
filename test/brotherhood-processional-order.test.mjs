import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { orderProcessionalItems, processionalRank, orderBrotherhoodSteps, isOtherProcessionalStep } from '../lib/brotherhood-processional-order.js'

test('ordena misterio y Señor o Cristo antes que Virgen o palio', () => {
  const items = [
    { nombre: 'Paso de palio de la Virgen de la Esperanza', tipo: 'Palio' },
    { nombre: 'Paso de Nuestro Padre Jesús de la Salud', tipo: 'Nazareno' },
    { nombre: 'Paso de misterio de la Sagrada Cena', tipo: 'Misterio' },
  ]

  assert.deepEqual(
    orderProcessionalItems(items).map((item) => item.tipo),
    ['Misterio', 'Nazareno', 'Palio']
  )
})

test('reconoce Señor y Virgen aun cuando el tipo es genérico', () => {
  assert.ok(processionalRank({ nombre: 'Santísimo Cristo de la Sangre', tipo: 'Paso' }) < processionalRank({ nombre: 'Santísima Virgen de la Encarnación', tipo: 'Paso' }))
})

test('conserva el orden de entrada entre elementos de la misma categoría', () => {
  const items = [
    { nombre: 'Primer paso de Cristo', tipo: 'Cristo' },
    { nombre: 'Segundo paso de Cristo', tipo: 'Cristo' },
  ]

  assert.deepEqual(orderProcessionalItems(items), items)
})

test('la ficha ofrece un acceso directo al bloque compacto de estrenos', () => {
  const page = readFileSync(new URL('../app/hermandades/[slug]/page.js', import.meta.url), 'utf8')
  const component = readFileSync(new URL('../components/BrotherhoodHeritageUpdates.js', import.meta.url), 'utf8')

  assert.doesNotMatch(page, /href: '#estrenos'/)
  assert.match(page, /<BrotherhoodHeritageUpdates[\s\S]*?items=\{h\.estrenos\}/)
  assert.match(component, /className=\{`heritage-timeline-block \$\{styles\.section\}`\} id="estrenos"/)
  assert.match(component, /data-heritage-updates="compact"/)
})

test('El Amor: Entrada en Jerusalén, Cristo y Socorro aunque lleguen desordenados', () => {
  const steps = [
    { slug: 'paso-palio-socorro-amor', nombre: 'Paso de palio de Nuestra Señora del Socorro', tipo: 'Palio' },
    { slug: 'paso-cristo-amor-sevilla', nombre: 'Paso del Santísimo Cristo del Amor', tipo: 'Cristo' },
    { slug: 'paso-sagrada-entrada-jerusalen-amor', nombre: 'Paso de la Sagrada Entrada en Jerusalén', tipo: 'Entrada en Jerusalén' },
  ]
  assert.deepEqual(orderBrotherhoodSteps(steps).map(s => s.slug), [
    'paso-sagrada-entrada-jerusalen-amor', 'paso-cristo-amor-sevilla', 'paso-palio-socorro-amor',
  ])
})

test('Los tres pasos de cada cortejo conservan las precedencias documentadas', () => {
  const palio = { slug: 'palio', tipo: 'Palio', nombre: 'Nuestra Señora del Socorro' }
  for (const first of [
    { slug: 'paso-humildad-cerro-aguila', tipo: 'Nazareno' },
    { slug: 'paso-divina-misericordia-siete-palabras', tipo: 'Nazareno' },
    { slug: 'paso-cristo-coronacion-espinas-valle', tipo: 'Misterio' },
    { slug: 'paso-misterio-sagrado-decreto-trinidad', tipo: 'Misterio' },
  ]) {
    const second = { slug: 'segundo', tipo: 'Misterio', nombre: 'Paso de misterio del Cristo' }
    assert.deepEqual(orderBrotherhoodSteps([palio, second, first]), [first, second, palio])
  }
})

test('El Santo Entierro: Triunfo, Urna, Duelo; la gloria no se numera como penitencia', () => {
  const triumph = { tipo: 'Alegórico', nombre: 'Paso del Triunfo de la Santa Cruz' }
  const urn = { tipo: 'Urna', nombre: 'Paso de la urna del Santísimo Cristo Yacente' }
  const duelo = { tipo: 'Misterio', nombre: 'Paso del Duelo de María Santísima de Villaviciosa' }
  const gloria = { tipo: 'Paso procesional de Gloria', nombre: 'Paso de Jesús' }
  assert.deepEqual(orderBrotherhoodSteps([gloria, duelo, urn, triumph]), [triumph, urn, duelo, gloria])
  assert.equal(isOtherProcessionalStep(gloria), true)
  assert.equal(isOtherProcessionalStep(duelo), false)
})

test('Coria: la Piedad del Sábado Santo no pertenece al cortejo del Martes Santo', () => {
  const mystery = { tipo: 'Misterio', nombre: 'Jesús de la Paz' }
  const palio = { tipo: 'Palio', nombre: 'Gracia y Esperanza' }
  const piedad = { slug: 'paso-piedad-san-jose-coria-del-rio', tipo: 'Piedad', nombre: 'Piedad' }
  assert.deepEqual(orderBrotherhoodSteps([piedad, palio, mystery]), [mystery, palio, piedad])
  assert.equal(isOtherProcessionalStep(piedad), true)
})
