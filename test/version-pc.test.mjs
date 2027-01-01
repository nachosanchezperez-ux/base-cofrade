import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('versión PC: agenda en rejilla por día, igualás a dos columnas y portada equilibrada', () => {
  // HC-AGENDA-DIA-07: «Próximos» usa la rejilla del tablero del día.
  const boardCss = read('components/AgendaDayBoard.module.css')
  assert.match(boardCss, /@media \(min-width: 900px\) \{\n  \.grid \{\n    grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/)
  assert.match(read('components/AgendaCofradeDirectoryV4.js'), /<AgendaDayBoardSection/)
  const crewCss = read('components/CrewEventDirectory.module.css')
  assert.match(crewCss, /@media\(min-width:1100px\)\{[\s\S]*\.list\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(crewCss, /\.filters\{grid-template-columns:repeat\(6,minmax\(0,1fr\)\)\}/)
  assert.match(read('components/HomeCrewCalls.module.css'), /\.rail \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
})
