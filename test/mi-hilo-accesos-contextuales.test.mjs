import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('«Tus hermandades» de la Agenda lleva a Mi Hilo y lo mide', () => {
  const source = read('components/AgendaFollowedInPeriod.js')
  assert.match(source, /href="\/mi-hilo"/)
  assert.doesNotMatch(source, /href="\/agenda-cofrade\?mis=1"/)
  assert.match(source, /trackEvent\('mi_hilo_entry', \{ placement: 'agenda_periodo' \}\)/)
  // Sigue sin pintarse nada a quien no sigue ninguna hermandad.
  assert.match(source, /if \(!followed\.length\) return null/)
})

test('«Mi programa» enlaza Mi Hilo solo cuando hay cofradías marcadas', () => {
  const source = read('components/HolyWeekProgramme.js')
  assert.match(source, /\{mine\.length \? <p className=\{styles\.mineMore\}><Link href="\/mi-hilo"/)
  assert.match(source, /placement: 'programa_de_mano'/)
  assert.match(read('components/HolyWeekProgramme.module.css'), /\.mine > \.mineMore a \{[^}]*min-height: 44px/)
})
