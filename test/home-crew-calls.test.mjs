import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildHomeCrewCalls, compactCrewEvent, homeCrewUrgency } from '../lib/home-crew-calls.js'

const base = {
  brotherhoodName: 'Hermandad de la Salud',
  municipality: 'Sevilla',
  eventStatus: 'announced',
  agents: [{ name: 'Capataz Uno', roleName: 'Capataz', isPrimary: true }],
}
const event = (overrides) => compactCrewEvent({ ...base, ...overrides })

const events = [
  event({ id: 'pasada', title: 'Igualá pasada', date: '2026-10-15', startTime: '21:00', eventTypeLabel: 'Igualá', brotherhoodId: 'g', detailHref: '/igualas-y-ensayos#convocatoria-pasada' }),
  event({ id: 'muda', title: 'Mudá del paso', date: '2026-10-20', timeText: 'A continuación de la igualá', eventTypeLabel: 'Mudá', brotherhoodId: 'c', detailHref: '/igualas-y-ensayos#convocatoria-muda' }),
  event({ id: 'iguala', title: 'Igualá del paso', date: '2026-10-20', startTime: '21:00', eventTypeLabel: 'Igualá', brotherhoodId: 'c', detailHref: '/igualas-y-ensayos#convocatoria-iguala' }),
  event({ id: 'salud', title: 'Primera igualá de la Salud', date: '2026-10-17', startTime: '21:00', eventTypeLabel: 'Igualá', brotherhoodId: 's', detailHref: '/igualas-y-ensayos#convocatoria-salud' }),
  event({ id: 'anulada', title: 'Ensayo anulado', date: '2026-10-18', eventTypeLabel: 'Ensayo', brotherhoodId: 'x', eventStatus: 'cancelled' }),
  event({ id: 'prado', title: 'Igualá del Prado', date: '2026-11-12', startTime: '21:00', eventTypeLabel: 'Igualá', brotherhoodId: 'p' }),
]

test('la portada muestra las próximas igualás por orden, sin pasadas ni anuladas', () => {
  const calls = buildHomeCrewCalls(events, { today: '2026-10-16' })
  assert.equal(calls.cards.length, 3)
  assert.deepEqual(calls.cards.map((card) => card.key), ['salud', 'iguala', 'prado'])
  assert.equal(calls.total, 3)
  assert.equal(calls.href, '/igualas-y-ensayos')
  const [first] = calls.cards
  assert.equal(first.urgency, 'Mañana')
  assert.deepEqual(first.time, { main: '21:00', detail: '' })
  assert.equal(first.dateParts.weekday, 'SÁB')
  assert.equal(first.agent, 'Capataz: Capataz Uno')
  assert.equal(first.href, '/igualas-y-ensayos#convocatoria-salud')
})

test('la igualá y su mudá «a continuación» son una sola fila', () => {
  const card = buildHomeCrewCalls(events, { today: '2026-10-16' }).cards[1]
  assert.equal(card.title, 'Igualá del paso')
  assert.equal(card.type, 'Igualá y mudá')
  assert.equal(card.urgency, 'En 4 días')
})

test('respeta el límite y oculta el bloque si no hay convocatorias', () => {
  const limited = buildHomeCrewCalls(events, { today: '2026-10-16', limit: 1 })
  assert.equal(limited.cards.length, 1)
  assert.equal(limited.total, 3)
  assert.equal(buildHomeCrewCalls(events, { today: '2026-12-01' }), null)
  assert.equal(buildHomeCrewCalls([], { today: '2026-10-16' }), null)
})

test('urgencia solo para la semana próxima', () => {
  assert.equal(homeCrewUrgency('2026-10-16', '2026-10-16'), 'Hoy')
  assert.equal(homeCrewUrgency('2026-10-23', '2026-10-16'), 'En 7 días')
  assert.equal(homeCrewUrgency('2026-10-30', '2026-10-16'), '')
})

test('la portada enlaza al calendario y no crea URLs nuevas', () => {
  const home = readFileSync(new URL('../components/HomePageV2.js', import.meta.url), 'utf8')
  assert.match(home, /<HomeCrewCalls calls=\{crewCalls\}/)
  assert.ok(home.indexOf('HomeAgendaNow agenda') < home.indexOf('HomeCrewCalls calls'))
  const snapshot = readFileSync(new URL('../lib/supabase/home-snapshot.js', import.meta.url), 'utf8')
  assert.match(snapshot, /buildHomeCrewCalls\(snapshot\.crewEvents/)
  assert.equal(compactCrewEvent({ id: 'x' }).href, '/igualas-y-ensayos')
})

test('portada de 5 bloques: igualás dentro de la Agenda y Descubre reúne hoy e hilos', () => {
  const home = readFileSync(new URL('../components/HomePageV2.js', import.meta.url), 'utf8')
  assert.match(home, /<HomeAgendaNow agenda=\{agendaNow\}>\s*<HomeCrewCalls calls=\{crewCalls\} embedded \/>/)
  // Portada v2 (paso 4): los últimos hilos pasan a «Novedades», junto a El Hilo se mueve.
  assert.match(home, /<HomeDiscover stats=\{exploreStats\}>\s*<HomeTodayV2 [^>]*embedded \/>\s*<\/HomeDiscover>/)
  assert.match(home, /<HomeUpdatesLink news=\{news\}>\s*<HomeRecentUploads threads=\{discoveryThreads\} \/>\s*<\/HomeUpdatesLink>/)
  assert.ok(home.indexOf('<HomeUpdatesLink') < home.indexOf('<HomeDiscover'))
  const sections = (home.match(/<(HomeHero|HomeAgendaNow|section|HomeUpdatesLink|HomeDiscover)\b/g) || []).length
  assert.equal(sections, 5)
})

test('portada aligerada: una tarjeta del día, los últimos hilos en lista y accesos secundarios como enlaces de texto', () => {
  const today = readFileSync(new URL('../components/HomeTodayV2.js', import.meta.url), 'utf8')
  assert.match(today, /const secondaryCards = embedded \? \[\] :/)
  const threads = readFileSync(new URL('../components/HomeRecentUploads.js', import.meta.url), 'utf8')
  // Portada v2 (paso 4): tarjetas que enlazan cada una a su ficha, con cuándo se subió.
  assert.match(threads, /<Link className=\{styles\.card\} href=\{item\.href\}/)
  assert.match(threads, /item\.dateLabel/)
  assert.doesNotMatch(threads, /'use client'/)
  const discover = readFileSync(new URL('../components/HomeDiscover.js', import.meta.url), 'utf8')
  assert.match(discover, /\{children\}/)
  assert.doesNotMatch(discover, /styles\.moreText/)
})

// 29/11/2026 a las 23:00 la igualá de las 16:30 seguía como «Hoy 16:30».
test('las igualás de hoy ya pasadas salen de la portada, con su mudá a continuación', async () => {
  const { isCrewCallOver } = await import('../lib/home-crew-calls.js')
  const now = new Date('2026-11-29T22:00:00Z')
  const today = [
    event({ id: 'humildad', title: 'Igualá de la Humildad', date: '2026-11-29', startTime: '16:30', eventTypeLabel: 'Igualá', brotherhoodId: 'h' }),
    event({ id: 'humildad-muda', title: 'Mudá', date: '2026-11-29', timeText: 'A continuación', eventTypeLabel: 'Mudá', brotherhoodId: 'h' }),
    event({ id: 'noche', title: 'Ensayo de noche', date: '2026-11-29', startTime: '22:00', endTime: '23:30', eventTypeLabel: 'Ensayo', brotherhoodId: 'n' }),
    event({ id: 'manana', title: 'Igualá de mañana', date: '2026-11-30', startTime: '21:00', eventTypeLabel: 'Igualá', brotherhoodId: 'm' }),
  ]
  assert.equal(isCrewCallOver(today[0], now), true)
  assert.equal(isCrewCallOver(today[2], now), false)
  const calls = buildHomeCrewCalls(today, { now })
  assert.deepEqual(calls.cards.map((card) => card.key), ['noche', 'manana'])
  assert.equal(calls.total, 2)
  assert.equal(buildHomeCrewCalls(today.slice(0, 2), { now }), null)
})

// Portada v2, paso 3: calendario de dos semanas, paso y color de la hermandad.
test('el paso de la convocatoria se resume en una etiqueta corta', async () => {
  const { crewStepLabel } = await import('../lib/home-crew-calls.js')
  assert.equal(crewStepLabel([{ name: 'Paso de palio de María Santísima de la Salud' }]), 'Palio')
  assert.equal(crewStepLabel([{ name: 'Paso de misterio de la Paz' }, { name: 'Paso de palio de la Paz' }]), 'Misterio y palio')
  assert.equal(crewStepLabel([{ name: 'Paso de Cristo del Señor de la Salud' }]), 'Cristo')
  assert.equal(crewStepLabel([]), '')
  // «Señora» no es «Señor»: la Virgen sin palio no se etiqueta como Cristo.
  assert.equal(crewStepLabel([{ name: 'Paso de Nuestra Señora de la Soledad de La Algaba' }]), 'Virgen')
  assert.equal(crewStepLabel([{ name: 'Paso del Santo Entierro de Coria del Río' }, { name: 'Paso de Nuestra Señora de la Soledad Coronada · Viernes Santo' }]), 'Virgen')
  assert.equal(crewStepLabel([{ name: 'Paso de misterio del Señor de la Sagrada Cena' }]), 'Misterio')
  assert.equal(crewStepLabel([{ name: 'Paso de la Piedad de San José de Coria del Río' }]), '')
  assert.equal(compactCrewEvent({ id: 'a', steps: [{ name: 'Paso de palio' }], placeName: 'Casa Hermandad' }).step, 'Palio')
})

test('calendario de dos semanas desde el lunes, con el número de convocatorias de cada día', () => {
  const calls = buildHomeCrewCalls([
    event({ id: 'a', date: '2026-11-30', startTime: '21:00', eventTypeLabel: 'Igualá', brotherhoodId: 'a' }),
    event({ id: 'b', date: '2026-12-12', startTime: '10:00', eventTypeLabel: 'Igualá', brotherhoodId: 'b' }),
    event({ id: 'c', date: '2026-12-12', startTime: '10:00', eventTypeLabel: 'Igualá', brotherhoodId: 'c' }),
  ], { today: '2026-12-02', now: new Date('2026-12-02T08:00:00Z') })
  assert.equal(calls.calendar.length, 14)
  assert.equal(calls.calendar[0].date, '2026-11-30')
  assert.equal(calls.calendar[0].isPast, true)
  assert.equal(calls.calendar[0].count, 0)
  assert.equal(calls.calendar[2].isToday, true)
  assert.equal(calls.calendar.find((day) => day.date === '2026-12-12').count, 2)
})

test('cada tarjeta lleva el color de su hermandad (o el azul de Hilo)', () => {
  const colorsById = new Map([['s', ['#FFFFFF', '#1F5A3A']]])
  const calls = buildHomeCrewCalls(events, { today: '2026-10-16', colorsById })
  assert.equal(calls.cards[0].color.bg, '#1F5A3A')
  assert.equal(calls.cards[1].color.bg, '#112339')
  const component = readFileSync(new URL('../components/HomeCrewCalls.js', import.meta.url), 'utf8')
  assert.doesNotMatch(component, /'use client'/)
})
