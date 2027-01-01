import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  agendaItemCalendarUrl,
  agendaItemVEvent,
  brotherhoodCalendarItems,
  buildAgendaCalendar,
  icsEscape,
  icsFold,
  icsResponseHeaders,
} from '../lib/agenda-ics.js'
import { brotherhoodCalendarPath, calendarSubscribeLinks, localityCalendarPath } from '../lib/agenda-ics-links.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const now = new Date('2026-10-16T10:00:00Z')

const outing = {
  key: 'processions:abc-123',
  category: 'processions',
  title: 'Procesión de Nuestra Señora del Rosario',
  categoryLabel: 'Procesión de Gloria',
  organizer: 'Hermandad del Rosario',
  organizerHref: '/hermandades/rosario-barrio-leon-sevilla',
  date: '2026-10-18',
  startTime: '19:30',
  endTime: '00:30',
  place: 'Parroquia de San Sebastián',
  municipality: 'Sevilla',
  routeText: 'Salida, Plaza, Calle Real, Entrada',
  href: '/procesiones-de-gloria/rosario-barrio-leon-2026',
}

test('el texto se escapa según RFC 5545', () => {
  assert.equal(icsEscape('Calle Real, 3; Sevilla\\Triana\nSalida'), 'Calle Real\\, 3\\; Sevilla\\\\Triana\\nSalida')
})

test('las líneas largas se pliegan a 75 octetos sin partir caracteres', () => {
  const line = `SUMMARY:${'Procesión de María Santísima '.repeat(6)}`
  const folded = icsFold(line).split('\r\n')
  assert.ok(folded.length > 1)
  for (const [index, part] of folded.entries()) {
    assert.ok(new TextEncoder().encode(part).length <= 75, part)
    if (index) assert.ok(part.startsWith(' '))
  }
  assert.equal(folded.map((part, index) => (index ? part.slice(1) : part)).join(''), line)
})

test('un acto con hora usa la zona de Madrid y la recogida de madrugada pasa al día siguiente', () => {
  const lines = agendaItemVEvent(outing, { now })
  assert.ok(lines.includes('DTSTART;TZID=Europe/Madrid:20261018T193000'))
  assert.ok(lines.includes('DTEND;TZID=Europe/Madrid:20261019T003000'))
  assert.ok(lines.includes('UID:acto-processions-abc-123@hilocofrade.es'))
  assert.ok(lines.includes('DTSTAMP:20261016T100000Z'))
  assert.ok(lines.includes('LOCATION:Parroquia de San Sebastián\\, Sevilla'))
  assert.ok(lines.includes('URL:https://hilocofrade.es/procesiones-de-gloria/rosario-barrio-leon-2026'))
  assert.ok(lines.includes('STATUS:CONFIRMED'))
})

test('sin hora es de día completo, con fin exclusivo; sin hora de recogida no inventa duración', () => {
  const allDay = agendaItemVEvent({ ...outing, startTime: '', endTime: '', date: '2026-11-01', endDate: '2026-11-03' }, { now })
  assert.ok(allDay.includes('DTSTART;VALUE=DATE:20261101'))
  assert.ok(allDay.includes('DTEND;VALUE=DATE:20261104'))
  const openEnd = agendaItemVEvent({ ...outing, endTime: '' }, { now })
  assert.equal(openEnd.some((line) => line.startsWith('DURATION:') || line.startsWith('DTEND')), false)
})

test('los actos sin fecha o sin título no generan evento, y los suspendidos se marcan', () => {
  assert.deepEqual(agendaItemVEvent({ ...outing, date: '' }, { now }), [])
  assert.deepEqual(agendaItemVEvent({ ...outing, title: '' }, { now }), [])
  assert.ok(agendaItemVEvent({ ...outing, isCancelled: true }, { now }).includes('STATUS:CANCELLED'))
})

test('el enlace del acto respeta la política de URLs de la Agenda', () => {
  assert.equal(agendaItemCalendarUrl(outing), 'https://hilocofrade.es/procesiones-de-gloria/rosario-barrio-leon-2026')
  assert.equal(
    agendaItemCalendarUrl({ ...outing, href: '/hermandades/rosario-barrio-leon-sevilla' }),
    'https://hilocofrade.es/agenda-cofrade#acto-processions-abc-123'
  )
})

test('el calendario es válido: cabecera, zona horaria, CRLF y nombre', () => {
  const ics = buildAgendaCalendar({ name: 'Rosario · Hilo Cofrade', items: [outing, { ...outing, date: '' }], now })
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Hilo Cofrade//Agenda Cofrade//ES\r\n'))
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'))
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 1)
  assert.match(ics, /BEGIN:VTIMEZONE\r\nTZID:Europe\/Madrid/)
  assert.match(ics, /X-WR-CALNAME:Rosario · Hilo Cofrade/)
  assert.doesNotMatch(ics.replace(/\r\n/g, ''), /\n/)
})

test('la suscripción de una Hermandad incluye lo que organiza o en lo que participa', () => {
  const items = [
    outing,
    { ...outing, key: 'concerts:1', organizerHref: '/bandas/x', relatedBrotherhoodHref: '/hermandades/rosario-barrio-leon-sevilla#agenda' },
    { ...outing, key: 'processions:2', organizerHref: '/hermandades/otra' },
    { ...outing, key: 'processions:3', isPast: true },
  ]
  assert.deepEqual(brotherhoodCalendarItems(items, 'rosario-barrio-leon-sevilla').map((item) => item.key), ['processions:abc-123', 'concerts:1'])
})

test('enlaces de suscripción: webcal y Google Calendar, solo para rutas válidas', () => {
  assert.equal(brotherhoodCalendarPath('san-benito'), '/calendario/hermandad/san-benito.ics')
  assert.equal(localityCalendarPath('sevilla-capital'), '/calendario/localidad/sevilla-capital.ics')
  assert.equal(brotherhoodCalendarPath('../x'), '')
  const links = calendarSubscribeLinks('/calendario/hermandad/san-benito.ics')
  assert.equal(links.webcal, 'webcal://hilocofrade.es/calendario/hermandad/san-benito.ics')
  assert.equal(links.google, `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(links.webcal)}`)
  assert.equal(calendarSubscribeLinks('/agenda-cofrade'), null)
})

test('las respuestas .ics no se indexan y /calendario/ queda fuera del rastreo', () => {
  const headers = icsResponseHeaders('acto.ics', { attachment: true })
  assert.equal(headers['Content-Type'], 'text/calendar; charset=utf-8')
  assert.equal(headers['X-Robots-Tag'], 'noindex, nofollow')
  assert.match(headers['Content-Disposition'], /^attachment; filename="acto\.ics"$/)
  assert.equal((read('app/robots.js').match(/'\/calendario\/'/g) || []).length, 2)
  for (const route of ['acto/[id]', 'hermandad/[slug]', 'localidad/[slug]']) {
    const source = read(`app/calendario/${route}/route.js`)
    assert.match(source, /export const revalidate = 900/, route)
    assert.match(source, /status: 404/, route)
  }
})

test('las tarjetas de la Agenda, la ficha de Hermandad y la guía local ofrecen el calendario', () => {
  assert.match((read('components/AgendaCofradeDirectoryV4.js') + read('components/AgendaActSheet.js') + read('components/AgendaActDetailParts.js') + read('components/AgendaDayBoard.js')), /calendarHref=\{item\.date \? `\/calendario\/acto\/\$\{agendaEventAnchor\(item\)\}\.ics` : ''\}/)
  assert.match(read('components/ShareActions.js'), /trackEvent\('calendar_add'/)
  assert.match(read('components/BrotherhoodNextAppointment.js'), /brotherhoodCalendarPath\(brotherhoodSlug\)/)
  assert.match(read('app/hermandades/[slug]/page.js'), /<BrotherhoodNextAppointment[\s\S]*?brotherhoodSlug=\{h\.slug\}/)
  assert.match(read('components/MunicipalityAgendaHub.js'), /localityCalendarPath\(hub\.slug\)/)
})

test('la descripción conserva los horarios en texto pero no repite fechas en bruto', () => {
  const withHours = agendaItemVEvent({ ...outing, startTime: '', timeText: '09:00–14:00 y 17:00–21:00' }, { now }).join('\n')
  assert.match(withHours, /09:00–14:00 y 17:00–21:00/)
  const rawDates = agendaItemVEvent({ ...outing, startTime: '', timeText: '2026-10-17 a 2026-10-18' }, { now }).join('\n')
  assert.doesNotMatch(rawDates, /2026-10-17 a/)
})

test('un resumen que solo es el rango de fechas en bruto no se repite', () => {
  const lines = agendaItemVEvent({ ...outing, summary: '2026-10-17 a 2026-10-18' }, { now }).join('\n')
  assert.doesNotMatch(lines, /2026-10-17 a/)
  const real = agendaItemVEvent({ ...outing, summary: 'Besamanos del 6 al 8 de diciembre.' }, { now }).join('\n')
  assert.match(real, /Besamanos del 6 al 8 de diciembre/)
})

test('la coronación con hora textual conserva las 10:00 sin inventar duración', () => {
  const cult = { key: 'devotions:coronation', category: 'devotions', title: 'Coronación', date: '2026-11-08', startTime: '', timeText: '10:00' }
  const lines = agendaItemVEvent(cult, { now })
  assert.ok(lines.includes('DTSTART;TZID=Europe/Madrid:20261108T100000'))
  assert.ok(!lines.some((line) => /^(DTEND|DURATION)/.test(line)))
  assert.match(buildAgendaCalendar({ items: [cult], now }), /DTSTART;TZID=Europe\/Madrid:20261108T100000/)
})

test('un texto de turnos, una estimación o una hora inválida no inventa un inicio ICS', () => {
  for (const timeText of ['09:00–14:00 y 17:00–21:00', 'Hacia las 10:00', '25:00', 'Por confirmar']) {
    const lines = agendaItemVEvent({ title: 'Besamanos', date: '2026-11-14', endDate: '2026-11-15', timeText }, { now })
    assert.ok(lines.includes('DTSTART;VALUE=DATE:20261114'), timeText)
    assert.ok(lines.includes('DTEND;VALUE=DATE:20261116'), timeText)
    assert.ok(lines.some((line) => line.startsWith('DESCRIPTION:') && line.includes(timeText)), timeText)
  }
})


test('la hora textual de un culto de varios días no elimina su intervalo de fechas', () => {
  const lines = agendaItemVEvent({ title: 'Triduo', date: '2026-11-13', endDate: '2026-11-15', timeText: '20:00' }, { now })
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20261113'))
  assert.ok(lines.includes('DTEND;VALUE=DATE:20261116'))
  assert.ok(lines.some((line) => line.startsWith('DESCRIPTION:') && line.includes('20:00')))
})

const barzola = {
  key: 'devotions:dba71afb-0e1f-4e07-b101-02c18cc0f1ad',
  category: 'devotions',
  categoryLabel: 'Besamanos',
  title: 'Besamanos a Santa María de la Encarnación Dolorosa',
  date: '2026-12-17',
  endDate: '2026-12-20',
  timeText: '11:00',
  summary: 'Interrumpido durante la misa: jueves, viernes y sábado a las 19:00; domingo a las 12:30.',
  daySchedules: [
    { celebrationDate: '2026-12-20', timeText: '11:00–14:00 y 17:00–21:00' },
    { celebrationDate: '2026-12-19', timeText: '11:00–21:00', startTime: '11:00' },
    { celebrationDate: '2026-12-17', timeText: '11:00–14:00 y 17:00–21:00' },
    { celebrationDate: '2026-12-18', timeText: '11:00–21:00' },
  ],
}

test('la descarga de la Barzola muestra cada jornada y conserva un único evento y UID', () => {
  const serialized = buildAgendaCalendar({ items: [barzola], now }).replace(/\r\n /g, '')
  const description = serialized.split('\r\n').find((line) => line.startsWith('DESCRIPTION:'))
  assert.ok(description.includes([
    '17/12/2026: 11:00–14:00 y 17:00–21:00',
    '18/12/2026: 11:00–21:00',
    '19/12/2026: 11:00–21:00',
    '20/12/2026: 11:00–14:00 y 17:00–21:00',
  ].join('\\n')))
  assert.ok(!description.includes('\\n11:00\\n'))
  assert.ok(description.includes('Interrumpido durante la misa'))
  assert.equal(serialized.match(/BEGIN:VEVENT/g).length, 1)
  assert.ok(serialized.includes('UID:acto-devotions-dba71afb-0e1f-4e07-b101-02c18cc0f1ad@hilocofrade.es\r\n'))
  assert.ok(serialized.includes('DTSTART;VALUE=DATE:20261217\r\nDTEND;VALUE=DATE:20261221\r\n'))
})

test('el calendario de Lebrija no convierte la eucaristía en apertura y respeta el texto de clausura', () => {
  const item = {
    ...barzola,
    title: 'Besamanos de los Dolores de Lebrija',
    date: '2026-12-18',
    timeText: 'Tras la misa de las 19:30 h',
    summary: 'El domingo la eucaristía es a las 10:30 h.',
    daySchedules: [
      { celebrationDate: '2026-12-18', timeText: 'Tras la misa de las 19:30 h' },
      { celebrationDate: '2026-12-19', timeText: '12:00–14:00 y 17:00–20:00 h', startTime: '12:00' },
      { celebrationDate: '2026-12-20', timeText: 'Clausura a las 19:00 h; apertura no indicada' },
    ],
  }
  const lines = agendaItemVEvent(item, { now })
  const description = lines.find((line) => line.startsWith('DESCRIPTION:'))
  assert.ok(description.includes('18/12/2026: Tras la misa de las 19:30 h'))
  assert.ok(description.includes('19/12/2026: 12:00–14:00 y 17:00–20:00 h'))
  assert.ok(description.includes('20/12/2026: Clausura a las 19:00 h\\; apertura no indicada'))
  assert.ok(!description.includes('20/12/2026: 10:30'))
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20261218'))
  assert.ok(lines.includes('DTEND;VALUE=DATE:20261221'))
})

test('usa una hora estructurada si falta el texto y no inventa horas para los días vacíos', () => {
  const item = { ...barzola, daySchedules: [
    { celebrationDate: '2026-12-18', startTime: '11:00' },
    { celebrationDate: '2026-12-19' },
    { celebrationDate: '2026-12-20', startTime: '25:30' },
    { celebrationDate: '2026-12-21', startTime: '11:00' },
  ] }
  const description = agendaItemVEvent(item, { now }).find((line) => line.startsWith('DESCRIPTION:'))
  assert.ok(description.includes('18/12/2026: 11:00'))
  for (const day of [19, 20, 21]) assert.ok(!description.includes(day + '/12/2026:'))
  assert.deepEqual(
    agendaItemVEvent({ ...outing, daySchedules: item.daySchedules }, { now }),
    agendaItemVEvent(outing, { now }),
  )
  const cancelled = agendaItemVEvent({ ...barzola, isCancelled: true }, { now })
  const withoutDescription = (lines) => lines.filter((line) => !line.startsWith('DESCRIPTION:'))
  assert.deepEqual(withoutDescription(cancelled), withoutDescription(agendaItemVEvent({ ...barzola, isCancelled: true, daySchedules: [] }, { now })))
  assert.ok(cancelled.includes('STATUS:CANCELLED'))
})
