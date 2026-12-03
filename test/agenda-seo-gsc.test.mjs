import test from 'node:test'
import assert from 'node:assert/strict'
import { extraordinarySeoCopy } from '../lib/seo-calendar.js'

test('Extraordinarias prioriza la consulta con señal real de GSC sin truncar metadata', () => {
  const { title, description } = extraordinarySeoCopy(2026)

  // 03/12/2026: calendario de Andalucía sin perder «Extraordinarias Sevilla».
  assert.equal(title, 'Extraordinarias Sevilla y Andalucía 2026')
  assert.match(title, /^Extraordinarias Sevilla/)
  assert.match(description, /^Procesiones y salidas extraordinarias de Sevilla y Andalucía en 2026:/)
  assert.ok(title.length <= 45)
  assert.ok(description.length <= 160)
})
