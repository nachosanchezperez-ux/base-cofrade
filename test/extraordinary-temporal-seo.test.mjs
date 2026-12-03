import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const page = readFileSync(new URL('../app/extraordinarias/page.js', import.meta.url), 'utf8')

test('Extraordinarias mantiene navegación SEO por meses con enlaces a guías', () => {
  assert.match(page, /groupUpcomingByMonth/)
  assert.match(page, /Próximas extraordinarias por meses/)
  assert.match(page, /href=\{outing\.detailHref\}/)
  assert.match(page, /upcomingOutings/)
})

test('el bloque de coronaciones nace de los datos y no de una lista manual', () => {
  assert.match(page, /function isCoronation/)
  assert.match(page, /coronations = upcomingOutings\.filter\(isCoronation\)/)
  assert.match(page, /Próximas coronaciones/)
  assert.doesNotMatch(page, /gerena-sangre-2026|regla-coronada|amparo-sevilla/)
})
