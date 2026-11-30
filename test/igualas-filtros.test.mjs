import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../components/CrewEventDirectory.js', import.meta.url), 'utf8')

test('igualás: los filtros guardan el id y mandan el nombre solo a la analítica', () => {
  assert.match(source, /function setTrackedFilter\(setter, filterType, value, label = value\) \{\s*setter\(value\)\s*trackFilter\(filterType, label\)/)
  for (const [setter, list] of [['setBrotherhood', 'brotherhoods'], ['setStep', 'steps'], ['setAgent', 'agents'], ['setMunicipality', 'municipalities']]) {
    assert.match(source, new RegExp(`setTrackedFilter\\(${setter}, '[a-z_]+', value, ${list}\\.find`), setter)
  }
})
