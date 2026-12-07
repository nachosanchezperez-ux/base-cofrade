import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveMusicChangeDay, musicChangeDaySlug } from '../lib/music-changes.js'

test('Piedad de Coria: the Saturday outing overrides the main Tuesday outing', () => {
  const day = resolveMusicChangeDay('Sábado Santo', 'Martes Santo')
  assert.equal(day, 'Sábado Santo')
  assert.equal(musicChangeDaySlug(day), 'sabado-santo')
})

test('Gilena: the same corporation retains its distinct Friday and Saturday outings', () => {
  assert.equal(resolveMusicChangeDay('Viernes Santo', 'Viernes Santo'), 'Viernes Santo')
  assert.equal(resolveMusicChangeDay('Sábado Santo', 'Viernes Santo'), 'Sábado Santo')
})

test('generic or missing outing labels fall back to the corporation day', () => {
  assert.equal(resolveMusicChangeDay('Estación de Penitencia', 'Martes Santo'), 'Martes Santo')
  assert.equal(resolveMusicChangeDay(null, 'Miércoles Santo'), 'Miércoles Santo')
  assert.equal(resolveMusicChangeDay(null, null), 'Semana Santa')
})
