// Ficha de Hermandad · acompañamientos de la próxima temporada (8/12/2026).
// Lo firmado para una temporada que aún no ha empezado se anuncia aparte
// («Lo acompañará desde 2027») sin sustituir a lo vigente.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  futureMusicAccompanimentPeriodIds,
  groupUpcomingAccompaniments,
  upcomingAccompanimentLabel,
} from '../lib/music-accompaniment-effective.js'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

test('etiqueta «Desde 2027» por año o por fecha exacta', () => {
  assert.equal(upcomingAccompanimentLabel({ year_from: 2027 }), 'Desde 2027')
  assert.equal(upcomingAccompanimentLabel({ date_from: '2027-03-21' }), 'Desde 2027')
  assert.equal(upcomingAccompanimentLabel({}), 'Próximamente')
})

test('un periodo de 2027 es futuro en diciembre de 2026 y deja de serlo en 2027', () => {
  const periods = [{ id: 'proximo', year_from: 2027 }, { id: 'vigente', year_from: 2019 }]
  assert.deepEqual([...futureMusicAccompanimentPeriodIds(periods, new Date('2026-12-08T12:00:00Z'))], ['proximo'])
  assert.deepEqual([...futureMusicAccompanimentPeriodIds(periods, new Date('2027-01-01T12:00:00Z'))], [])
})

test('agrupa por temporada conservando el orden', () => {
  const groups = groupUpcomingAccompaniments([
    { id: 'a', banda: 'Sangre de San Benito', desde: 'Desde 2027' },
    { id: 'b', banda: 'Otra', desde: 'Desde 2028' },
    { id: 'c', banda: 'Tercera', desde: 'Desde 2027' },
  ])
  assert.deepEqual(groups.map((group) => [group.label, group.items.map((item) => item.id)]), [['Desde 2027', ['a', 'c']], ['Desde 2028', ['b']]])
  assert.deepEqual(groupUpcomingAccompaniments(), [])
})

test('el cargador separa lo futuro en acompanamientoProximo y renueva la clave de caché', () => {
  const loader = read('lib/supabase/brotherhood-page.js')
  assert.match(loader, /acompanamientoProximo: upcomingItems/)
  assert.match(loader, /desde: upcomingAccompanimentLabel\(periodById\.get\(item\.id\)\)/)
  assert.match(loader, /acompanamientoProximo: currentMusic\.acompanamientoProximo \|\| \[\]/)
  assert.match(loader, /brotherhood-detail-v13-proxima-temporada/)
  // Lo vigente no cambia: lo futuro sigue fuera de acompanamientoActual.
  assert.match(loader, /acompanamientoActual: effectiveItems/)
})

test('la ficha lo muestra en el paso y en la Cruz de Guía, en los dos diseños', () => {
  const page = read('app/hermandades/[slug]/page.js')
  assert.match(page, /upcomingMusic: groupUpcomingAccompaniments\(stepAccompaniments\(upcomingMusicItems, paso\.id\)\)/)
  assert.match(page, /crossGuideUpcoming=\{crossGuideUpcoming\}/)
  assert.match(page, /<small>Música · \{group\.label\.toLowerCase\(\)\}<\/small>/)
  const chapter = read('components/BrotherhoodChapterProcession.js')
  assert.match(chapter, /Lo acompañará \$\{upcoming\.toLowerCase\(\)\}/)
  assert.match(chapter, /step\.upcomingMusic/)
})
