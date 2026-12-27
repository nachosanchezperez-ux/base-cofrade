import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PROGRAMME_RETURN_TTL, brotherhoodBase, programmeReturnEntry, readProgrammeReturn } from '../lib/programme-return.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const days = [{ id: 'jueves-santo', name: 'Jueves Santo' }, { id: 'viernes-santo', name: 'Viernes Santo' }]

test('volver al programa: se guarda la cofradía de la que se sale hacia la ficha', () => {
  assert.equal(brotherhoodBase('/hermandades/la-sangre-ecija#tunica-3'), '/hermandades/la-sangre-ecija')
  assert.equal(brotherhoodBase('/bandas/oliva'), '')

  const entry = programmeReturnEntry({ href: '/hermandades/la-sangre-ecija', itemId: 'jueves-santo--la-sangre-ecija', days, activeDayId: 'jueves-santo', search: '?municipio=ecija', now: 1000 })
  assert.deepEqual(entry, { brotherhood: '/hermandades/la-sangre-ecija', href: '/semana-santa-sevilla-2027/jueves-santo?municipio=ecija#jueves-santo--la-sangre-ecija', dayName: 'Jueves Santo', at: 1000 })

  // Desde el buscador, una cofradía de otra jornada vuelve a su jornada (sin el pueblo de esta).
  const other = programmeReturnEntry({ href: '/hermandades/el-silencio', itemId: 'viernes-santo--el-silencio', days, activeDayId: 'jueves-santo', search: '?municipio=ecija', now: 1000 })
  assert.equal(other.href, '/semana-santa-sevilla-2027/viernes-santo#viernes-santo--el-silencio')
  assert.equal(programmeReturnEntry({ href: '/bandas/oliva', itemId: 'jueves-santo--la-sed', days }), null)
  assert.equal(programmeReturnEntry({ href: '/hermandades/x', itemId: 'jornada-rara--x', days }), null)
  // Nada extraño de la URL viaja al enlace de vuelta.
  assert.equal(programmeReturnEntry({ href: '/hermandades/x', itemId: 'jueves-santo--x', days, activeDayId: 'jueves-santo', search: '?municipio=ecija&utm=1', now: 1 }).href, '/semana-santa-sevilla-2027/jueves-santo#jueves-santo--x')
})

test('volver al programa: solo en la ficha de esa Hermandad y durante unas horas', () => {
  const saved = JSON.stringify({ brotherhood: '/hermandades/la-sangre-ecija', href: '/semana-santa-sevilla-2027/jueves-santo#jueves-santo--la-sangre-ecija', dayName: 'Jueves Santo', at: 1_000_000 })
  assert.deepEqual(readProgrammeReturn(saved, '/hermandades/la-sangre-ecija', 1_000_500), { href: '/semana-santa-sevilla-2027/jueves-santo#jueves-santo--la-sangre-ecija', dayName: 'Jueves Santo' })
  assert.ok(readProgrammeReturn(saved, '/hermandades/la-sangre-ecija/dosier', 1_000_500))
  assert.equal(readProgrammeReturn(saved, '/hermandades/el-valle', 1_000_500), null)
  assert.equal(readProgrammeReturn(saved, '/hermandades/la-sangre-ecija', 1_000_000 + PROGRAMME_RETURN_TTL + 1), null)
  assert.equal(readProgrammeReturn('no es json', '/hermandades/la-sangre-ecija'), null)
  assert.equal(readProgrammeReturn(null, '/hermandades/la-sangre-ecija'), null)
  // Solo enlaces del propio programa: nada de direcciones de fuera.
  assert.equal(readProgrammeReturn(JSON.stringify({ brotherhood: '/hermandades/x', href: 'https://otra.web/', at: 1 }), '/hermandades/x', 2), null)
})

test('volver al programa: el programa lo recuerda y la ficha lo muestra', () => {
  const programme = read('components/HolyWeekProgramme.js')
  assert.match(programme, /onClickCapture=\{rememberReturn\}/)
  assert.match(programme, /sessionStorage\.setItem\(PROGRAMME_RETURN_KEY/)
  assert.match(read('app/hermandades/[slug]/layout.js'), /<ProgrammeReturn \/>/)
  const button = read('components/ProgrammeReturn.js')
  assert.match(button, /readProgrammeReturn\(raw, pathname\)/)
  assert.match(button, /<Link href=\{target\.href\}/)
})
