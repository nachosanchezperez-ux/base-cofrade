import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { marchSeoDescription } from '../lib/march-seo.js'
import { sentenceSeoDescription } from '../lib/seo.js'

const composer = (name) => ({ name, role: 'composer' })

test('un resumen con contenido se usa tal cual, sin repetir el autor', () => {
  const summary = 'Marcha de Carlos Guillén González dedicada a María Santísima de la Esperanza Macarena. La estrenó la Banda del Carmen de Salteras el 13 de marzo de 2026.'
  assert.equal(marchSeoDescription({ summary, authors: [composer('Carlos Guillén González')], listenings: [{}] }), summary)
})

test('reconoce al autor aunque el resumen lo nombre de forma abreviada', () => {
  const text = marchSeoDescription({ summary: 'Marcha de Abel Moreno dedicada a la Macarena.', authors: [composer('Abel Moreno Gómez')] })
  assert.doesNotMatch(text, /^Obra de/)
})

test('si el resumen no nombra al autor, va delante; un resumen corto se completa', () => {
  assert.equal(
    marchSeoDescription({
      summary: 'Marcha dedicada a la Divina Pastora de Cantillana.',
      authors: [composer('José Félix García')],
      documentedPerformances: 4,
      listenings: [{}],
    }),
    'Obra de José Félix García. Marcha dedicada a la Divina Pastora de Cantillana. 4 interpretaciones documentadas en crucetas musicales. Grabaciones disponibles.'
  )
})

test('los resúmenes de inventario se sustituyen por los datos de la ficha', () => {
  for (const summary of [
    'Obra documentada en el repertorio interpretado tras la Divina Pastora de Cantillana el 8 de septiembre de 2026.',
    'Composición del archivo musical de la Hermandad de San Benito.',
    'Marcha perteneciente al patrimonio musical documentado de la Hermandad del Baratillo.',
    'Marcha procesional documentada en el universo musical de Presentación al Pueblo.',
  ]) {
    assert.equal(
      marchSeoDescription({
        summary,
        authors: [composer('A Uno'), composer('B Dos')],
        dedications: [{ name: 'Nuestra Señora de la Salud' }],
        compositionYear: 2003,
        premiereBand: { name: 'Banda de Música X' },
      }),
      'Obra de A Uno y B Dos. Dedicatoria: Nuestra Señora de la Salud. Compuesta en 2003. Estreno: Banda de Música X.'
    )
  }
})

test('las notas internas de redacción nunca llegan a los buscadores', () => {
  for (const summary of [
    'Tipo de novedad: pendiente de verificar. Marcha dedicada al bicentenario de la Policía Nacional.',
    'Estreno anunciado para el 29 de noviembre de 2026 en Cádiz; ejecución efectiva pendiente de corroboración. Dedicada a Polillas.',
  ]) {
    assert.equal(marchSeoDescription({ summary, authors: [composer('Jorge Martín')] }), 'Obra de Jorge Martín.')
  }
})

test('una mención a la discografía no descarta una dedicatoria', () => {
  const text = marchSeoDescription({
    summary: 'Marcha procesional para banda de música dedicada a la Hermandad del Museo y documentada en la discografía de la Banda de Música Las Cigarreras.',
    authors: [composer('P. M.')],
  })
  assert.match(text, /dedicada a la Hermandad del Museo/)
})

test('sin compositor cuenta la adaptación, y sin datos no queda vacía', () => {
  assert.equal(
    marchSeoDescription({ authors: [{ name: 'Alejandro Blanco', role: 'adapter' }], listenings: [{}] }),
    'Adaptación de Alejandro Blanco. Grabaciones disponibles.'
  )
  assert.equal(marchSeoDescription({ name: 'Gloria', workType: 'Marcha procesional' }), 'Gloria, marcha procesional en Hilo Cofrade.')
})

test('nunca pasa de 160 caracteres y corta por frases cuando puede', () => {
  const text = marchSeoDescription({
    summary: 'Marcha de David Hurtado Torres dedicada a la Asunción Gloriosa e inspirada en un pasodoble muy conocido. La estrenó la Banda de Música de Nuestra Señora de la Soledad de Cantillana el 31 de julio de 2026.',
    authors: [composer('David Hurtado Torres')],
  })
  assert.ok(text.length <= 160)
  assert.match(text, /conocido\.$/)
})

test('la ficha de Marcha usa esta descripción', () => {
  const page = readFileSync(new URL('../app/marchas/[slug]/page.js', import.meta.url), 'utf8')
  assert.match(page, /const description = marchSeoDescription\(march\)/)
})

test('detalles de redacción: «e Isaac», dedicatorias casi iguales y formación', () => {
  assert.equal(
    marchSeoDescription({
      authors: [composer('Jorge Águila Ordóñez'), composer('Isaac Gómez')],
      dedications: [{ name: 'Nuestra Señora del Mayor Dolor en su Soledad' }, { name: 'Nuestra Señora del Mayor Dolor en su Soledad, titular de la Hermandad' }],
      musicType: 'Cornetas y tambores',
    }),
    'Obra de Jorge Águila Ordóñez e Isaac Gómez para cornetas y tambores. Dedicatoria: Nuestra Señora del Mayor Dolor en su Soledad.'
  )
})

test('dos nombres de pila sueltos en una dedicatoria no cuentan como mención del autor', () => {
  assert.match(
    marchSeoDescription({ summary: 'Marcha dedicada a María Santísima y San José.', authors: [composer('José María Pérez')] }),
    /^Obra de José María Pérez\./
  )
})

test('recortar por frases no pierde el principio cuando hay un ordinal («125.º»)', () => {
  const text = sentenceSeoDescription('Poema sinfónico de Daniel Albarrán Acosta por el 125.º aniversario fundacional de la Hermandad de San Roque. Lo estrenó la Banda de la Cruz Roja el 13 de marzo de 2026 en la Fundación Cajasol.')
  assert.equal(text, 'Poema sinfónico de Daniel Albarrán Acosta por el 125.º aniversario fundacional de la Hermandad de San Roque.')
})
