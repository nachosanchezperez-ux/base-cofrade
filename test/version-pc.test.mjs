import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('versión PC: agenda en rejilla por día, igualás a dos columnas y portada equilibrada', () => {
  const agendaCss = read('components/AgendaCofradeDirectoryMobile.module.css')
  assert.match(agendaCss, /@media \(min-width: 900px\) \{[\s\S]*\.dayCards \{ display: grid; grid-template-columns: repeat\(2/)
  assert.match(agendaCss, /@media \(min-width: 1280px\) \{\s*\.dayCards \{ grid-template-columns: repeat\(3/)
  assert.match(read('components/AgendaCofradeDirectoryV4.js'), /mobileStyles\.dayCards/)
  const crewCss = read('components/CrewEventDirectory.module.css')
  assert.match(crewCss, /@media\(min-width:1100px\)\{[\s\S]*\.list\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(crewCss, /\.filters\{grid-template-columns:repeat\(6,minmax\(0,1fr\)\)\}/)
  assert.match(read('components/HomeCrewCalls.module.css'), /\.rail \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
})
