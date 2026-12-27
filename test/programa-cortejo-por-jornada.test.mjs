import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { musicPeriodDayId } from '../lib/holy-week-programme-app.js'

const source = readFileSync(new URL('../lib/supabase/holy-week-programme.js', import.meta.url), 'utf8')

test('la jornada de un acompañamiento solo se lee cuando la nombra sin dudas', () => {
  assert.equal(musicPeriodDayId('Domingo de Ramos'), 'domingo-de-ramos')
  assert.equal(musicPeriodDayId('Viernes Santo'), 'viernes-santo')
  assert.equal(musicPeriodDayId('Madrugá'), 'madrugada')
  assert.equal(musicPeriodDayId('madrugada'), 'madrugada')
  assert.equal(musicPeriodDayId('Domingo de Resurrección'), 'domingo-de-resurreccion')
  // Genéricos o fuera de la Semana Santa: no se adivina la jornada.
  for (const type of ['Estación de Penitencia', 'Procesión', 'Gloria', '', null]) assert.equal(musicPeriodDayId(type), '')
})

test('provincia con varias salidas: cortejo por jornada desde su música publicada (Jesús Nazareno de Utrera)', () => {
  assert.match(source, /cortejoFor\(entity, \{ musicDay: pair\.dayId \}\)/)
  assert.match(source, /musicPeriodDayId\(period\.outing_type\) === entry\.musicDay/)
  // Sin música que nombre la jornada, la tarjeta sigue sin cortejo.
  assert.match(source, /if \(byDay && !periods\.length\) return \[\]/)
  // Ni pasos de la ficha sueltos ni insignias en esas tarjetas.
  assert.match(source, /const linkedIds = byDay \? \[\] :/)
  assert.match(source, /const extras = byDay \? null :/)
  // Nueva forma de los datos: clave de caché nueva.
  assert.match(source, /programme-v(11-cortejo-por-jornada|12-bandas-referencia)/)
})
