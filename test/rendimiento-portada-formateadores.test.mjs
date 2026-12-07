import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// #rendimiento-portada (07/12/2026): la Agenda creaba hasta ocho
// Intl.DateTimeFormat por acto en cada petición (~220 ms medidos en Vercel).
// Los formateadores se reutilizan; la hora sigue saliendo de cada `now`.
// Medición: registros de tiempo en una rama temporal de diagnóstico
// (diag/home-timing*), nunca en producción.

const NativeDateTimeFormat = Intl.DateTimeFormat
let constructed = 0
Intl.DateTimeFormat = new Proxy(NativeDateTimeFormat, {
  construct(target, args) {
    constructed += 1
    return Reflect.construct(target, args)
  },
})

const { dateTimeFormat } = await import('../lib/intl-format.js')
const { getProcessionLiveState } = await import('../lib/procession-live-status.js')
const { madridNow, isAgendaItemOver, temporalUrgencyLabel } = await import('../lib/agenda-clock.js')

const madridKey = (now) => new NativeDateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now)

test('el mismo formato se crea una sola vez y da el mismo texto', () => {
  const options = { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' }
  const first = dateTimeFormat('es-ES', options)
  assert.equal(dateTimeFormat('es-ES', { ...options }), first)
  assert.notEqual(dateTimeFormat('es-ES', { ...options, year: 'numeric' }), first)
  const date = new Date('2026-12-08T12:00:00Z')
  assert.equal(first.format(date), new NativeDateTimeFormat('es-ES', options).format(date))
})

test('calcular el estado de 1.000 salidas no crea un formateador por salida', () => {
  getProcessionLiveState({ date: '2026-12-08', startTime: '18:00', endTime: '23:00' }, new Date())
  const before = constructed
  for (let index = 0; index < 1000; index += 1) {
    getProcessionLiveState({ date: '2026-12-08', startTime: '18:00', endTime: '23:00' }, new Date(Date.UTC(2026, 11, 8, 12, index % 60)))
    isAgendaItemOver({ date: '2026-12-08', startTime: '18:00', endTime: '23:00' }, new Date(Date.UTC(2026, 11, 8, 12, index % 60)))
  }
  assert.ok(constructed - before <= 2, `se crearon ${constructed - before} formateadores`)
})

test('reloj simulado: antes, durante y después de una salida (Europe/Madrid)', () => {
  const outing = { date: '2026-12-08', startTime: '18:00', endTime: '23:00' }
  // 17:30 en Madrid (UTC+1 en diciembre).
  assert.equal(getProcessionLiveState(outing, new Date('2026-12-08T16:30:00Z')).isLive, false)
  // 20:00 en Madrid: en la calle.
  assert.equal(getProcessionLiveState(outing, new Date('2026-12-08T19:00:00Z')).isLive, true)
  // 00:30 del día 9 en Madrid (aún día 8 en algunos husos): finalizada.
  assert.equal(getProcessionLiveState(outing, new Date('2026-12-08T23:30:00Z')).state, 'done')
  // El mismo formateador compartido no arrastra la hora de la llamada anterior.
  assert.equal(getProcessionLiveState(outing, new Date('2026-12-08T19:00:00Z')).isLive, true)
})

test('reloj simulado: el cambio de día es el de Madrid, no el de UTC', () => {
  const beforeMidnight = new Date('2026-12-07T22:59:00Z') // 23:59 del 7 en Madrid
  const afterMidnight = new Date('2026-12-07T23:00:00Z') // 00:00 del 8 en Madrid
  assert.equal(madridNow(beforeMidnight).today, '2026-12-07')
  assert.equal(madridNow(afterMidnight).today, '2026-12-08')
  assert.equal(madridKey(afterMidnight), '2026-12-08')
  assert.equal(temporalUrgencyLabel('2026-12-08', madridNow(beforeMidnight).today), 'MAÑANA')
  assert.equal(temporalUrgencyLabel('2026-12-08', madridNow(afterMidnight).today), 'HOY')
  // Un acto del día 7 sin hora deja de estar vigente al pasar la medianoche.
  assert.equal(isAgendaItemOver({ date: '2026-12-07' }, beforeMidnight), false)
  assert.equal(isAgendaItemOver({ date: '2026-12-07' }, afterMidnight), true)
})

test('reloj simulado: cambio de hora de verano (28/03/2027, Domingo de Ramos)', () => {
  // 02:00 → 03:00 en Madrid. 01:30 UTC = 03:30 en Madrid.
  assert.equal(madridNow(new Date('2027-03-28T00:30:00Z')).today, '2027-03-28')
  const outing = { date: '2027-03-28', startTime: '15:00', endTime: '23:30' }
  assert.equal(getProcessionLiveState(outing, new Date('2027-03-28T12:59:00Z')).isLive, false) // 14:59
  assert.equal(getProcessionLiveState(outing, new Date('2027-03-28T13:01:00Z')).isLive, true) // 15:01
})

test('las rutas de cada petición no vuelven a crear formateadores por acto', () => {
  for (const file of [
    'lib/supabase/agenda-cofrade.js',
    'lib/procession-live-status.js',
    'lib/agenda-clock.js',
    'lib/home-agenda-types.js',
    'lib/home-temporal-agenda.js',
    'lib/home-crew-calls.js',
    'lib/home-live-status.js',
    'lib/agenda-temporal-display.js',
    'lib/home-season.js',
    'lib/crew-directory-view.js',
  ]) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /new Intl\.DateTimeFormat\(/, file)
  }
})

test('el snapshot de la portada lee las fuentes de la Agenda una sola vez', () => {
  const snapshot = readFileSync(new URL('../lib/supabase/home-snapshot.js', import.meta.url), 'utf8')
  const loader = snapshot.slice(snapshot.indexOf('async function loadHomeSnapshot'), snapshot.indexOf('const getCachedHomeSnapshot'))
  assert.equal((loader.match(/getAgendaCofradeAndSources\(\)/g) || []).length, 1)
  assert.doesNotMatch(loader, /getAgendaCofrade\(\)/)
  assert.match(loader, /getHomeAgendaCandidates\(\{ extraordinaryLimit: 24, sources: agendaSources \}\)/)
  // Si la lectura compartida falla, Destacados vuelve a su lectura propia.
  assert.match(loader, /agendaRead\.then\(\(\{ sources \}\) => sources, \(\) => null\)/)
  const candidates = readFileSync(new URL('../lib/supabase/home-upcoming-agenda.js', import.meta.url), 'utf8')
  assert.match(candidates, /sources \? \{ gloryDirectory: sources\.glories \|\| \[\], generalOutings: sources\.generalOutings \|\| \[\] \} : getHomeAgendaSources\(\)/)
})
