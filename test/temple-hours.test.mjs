import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildHolidayPayload,
  dayPlan,
  displaySeasons,
  formatDays,
  holidayInfo,
  madridParts,
  normalizeOpeningHours,
  openingHoursSpecification,
  openStatus,
  todayReliability,
  weeklyRows,
} from '../lib/temple-hours.js'
import { STRUCTURED_TEMPLES, PUBLIC_HOLIDAYS } from '../docs/hc-templos-01/horarios-estructurados.mjs'

const LJ = ['mon', 'tue', 'wed', 'thu']
const sample = normalizeOpeningHours({
  seasons: [
    { label: 'Invierno', from: '10-01', to: '05-31' },
    { label: 'Verano', from: '06-01', to: '09-30' },
  ],
  slots: [
    { kind: 'visit', days: LJ, start: '08:00', end: '13:30', season: 'invierno' },
    { kind: 'visit', days: LJ, start: '17:30', end: '21:00', season: 'invierno' },
    { kind: 'visit', days: ['fri'], start: '07:30', end: '22:00', season: 'invierno' },
    { kind: 'visit', days: ['sat', 'sun', 'hol'], start: '09:00', end: '14:00', season: 'invierno' },
    { kind: 'mass', days: ['mon', 'tue', 'wed', 'thu', 'fri'], start: '09:30', season: 'invierno' },
    { kind: 'mass', days: ['sun', 'hol'], start: '11:00', season: 'invierno' },
    { kind: 'visit', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], start: '09:00', end: '13:00', season: 'verano' },
  ],
  exceptions: [
    { kind: 'closed', from: '2026-12-24', to: '2026-12-24', label: 'Nochebuena' },
    { kind: 'cult', from: '2026-12-12', to: '2026-12-13', label: 'Besamanos', slots: [{ kind: 'cult', start: '10:00', end: '20:00', note: 'Besamanos' }] },
    { kind: 'hours', from: '2026-12-31', to: '2026-12-31', label: 'Fin de año', slots: [{ kind: 'visit', start: '10:00', end: '12:00' }] },
  ],
  source: { label: 'Web oficial', url: 'https://example.org/horarios' },
}).value

const holidays = buildHolidayPayload([
  { holiday_date: '2026-12-08', name: 'Inmaculada Concepción', scope: 'autonomico' },
  { holiday_date: '2026-12-25', name: 'Natividad del Señor', scope: 'autonomico' },
  { holiday_date: '2026-06-04', name: 'Corpus Christi', scope: 'local', municipality_id: 'sev' },
  { holiday_date: '2026-04-22', name: 'Feria', scope: 'local', municipality_id: 'otro' },
], { municipalityId: 'sev' })

test('valida y normaliza el horario estructurado sin perder nada', () => {
  assert.ok(sample)
  assert.equal(sample.version, 1)
  assert.equal(sample.seasons.length, 2)
  assert.equal(sample.slots.length, 7)
  assert.equal(sample.exceptions.length, 3)
  assert.deepEqual(sample.source, { label: 'Web oficial', url: 'https://example.org/horarios' })
})

test('rechaza datos ambiguos o mal formados', () => {
  const cases = [
    { slots: [{ kind: 'visit', days: ['mon'], start: '10:00' }] }, // visita sin cierre
    { slots: [{ kind: 'visit', days: ['mon'], start: '13:00', end: '10:00' }] }, // cierre anterior
    { slots: [{ kind: 'mass', days: [], start: '10:00' }] }, // sin días
    { slots: [{ kind: 'mass', days: ['mon'], start: '25:00' }] },
    { slots: [{ kind: 'mass', days: ['mon'], start: '10:00', season: 'nada' }] },
    { seasons: [{ label: 'Invierno', from: '13-01', to: '05-31' }] },
    { exceptions: [{ kind: 'hours', from: '2026-12-01', label: 'Sin franjas' }] },
    { exceptions: [{ kind: 'closed', from: '2026-12-05', to: '2026-12-01', label: 'Al revés' }] },
    { source: { label: 'Web', url: 'javascript:alert(1)' } },
  ]
  for (const input of cases) {
    assert.ok(normalizeOpeningHours(input).errors.length > 0, JSON.stringify(input))
  }
  assert.equal(normalizeOpeningHours('{roto').errors.length, 1)
  assert.equal(normalizeOpeningHours(null).value, null)
})

test('los días se agrupan en español natural', () => {
  assert.equal(formatDays(LJ), 'Lunes a jueves')
  assert.equal(formatDays(['sat', 'sun', 'hol']), 'Sábados, domingos y festivos')
  assert.equal(formatDays(['mon', 'wed', 'fri']), 'Lunes, miércoles y viernes')
  assert.equal(formatDays(['mon', 'tue', 'wed', 'thu', 'fri', 'sat']), 'Lunes a sábado')
  assert.equal(formatDays(['sun', 'hol']), 'Domingos y festivos')
})

test('Madrid: la fecha y el día se calculan en la zona del templo', () => {
  // 23:30 UTC del 7/12 = 00:30 del 8/12 en Madrid (invierno, UTC+1)
  assert.deepEqual(madridParts(new Date('2026-12-07T23:30:00Z')), { isoDate: '2026-12-08', year: 2026, weekday: 'tue', minutes: 30 })
  // Horario de verano (UTC+2)
  assert.equal(madridParts(new Date('2026-07-01T22:30:00Z')).isoDate, '2026-07-02')
})

test('un festivo usa las franjas de festivos y no las del día de la semana', () => {
  const holiday = holidayInfo(holidays, '2026-12-08')
  assert.deepEqual(holiday, { isHoliday: true, name: 'Inmaculada Concepción', known: true })
  const plan = dayPlan(sample, { isoDate: '2026-12-08', holiday })
  assert.deepEqual(plan.kinds.visit.map((slot) => slot.start), ['09:00'])
  assert.deepEqual(plan.kinds.mass.map((slot) => slot.start), ['11:00'])
  assert.deepEqual(plan.holidayFallback, [])
})

test('si el templo no publica horario de festivos, no se afirma nada ese día', () => {
  const hours = normalizeOpeningHours({ slots: [{ kind: 'visit', days: ['tue'], start: '10:00', end: '12:00' }] }).value
  const plan = dayPlan(hours, { isoDate: '2026-12-08', holiday: { isHoliday: true, known: true } })
  assert.deepEqual(plan.holidayFallback, ['visit'])
  assert.equal(openStatus(plan, 11 * 60), null)
})

test('temporadas que cruzan el año y vigencia', () => {
  const winter = dayPlan(sample, { isoDate: '2027-01-11', holiday: { isHoliday: false } })
  assert.deepEqual(winter.kinds.visit.map((slot) => slot.start), ['08:00', '17:30'])
  const summer = dayPlan(sample, { isoDate: '2026-07-06', holiday: { isHoliday: false } })
  assert.deepEqual(summer.kinds.visit.map((slot) => slot.start), ['09:00'])
  assert.equal(summer.kinds.mass.length, 0)
  const limited = normalizeOpeningHours({ validTo: '2027-05-30', slots: [{ kind: 'mass', days: ['sun'], start: '12:00' }] }).value
  assert.equal(dayPlan(limited, { isoDate: '2027-06-06' }).status, 'outside_validity')
  const onlyWinter = normalizeOpeningHours({ seasons: [{ label: 'Invierno', from: '10-01', to: '05-31' }], slots: [{ kind: 'mass', days: ['sun'], start: '12:00', season: 'invierno' }] }).value
  assert.equal(dayPlan(onlyWinter, { isoDate: '2026-07-05' }).status, 'no_season')
})

test('excepciones: cerrado, horario especial y culto extraordinario', () => {
  const closed = dayPlan(sample, { isoDate: '2026-12-24', holiday: { isHoliday: false } })
  assert.equal(closed.kinds.visit.length, 0)
  assert.deepEqual(openStatus(closed, 600), { state: 'closed_today' })
  assert.equal(closed.kinds.mass.length, 1, 'cerrar la visita no borra las misas')

  const special = dayPlan(sample, { isoDate: '2026-12-31', holiday: { isHoliday: false } })
  assert.deepEqual(special.kinds.visit.map((slot) => `${slot.start}-${slot.end}`), ['10:00-12:00'])

  const cult = dayPlan(sample, { isoDate: '2026-12-12', holiday: { isHoliday: false } })
  assert.equal(cult.kinds.cult[0].exception, 'Besamanos')
  assert.deepEqual(cult.kinds.visit.map((slot) => slot.start), ['09:00'])
})

test('Abierto ahora: solo con datos fiables', () => {
  const holiday = holidayInfo(holidays, '2027-01-11') // 2027 sin calendario cargado
  assert.equal(holiday.known, false)
  assert.equal(todayReliability(sample, { verifiedAt: '2026-12-01', isoDate: '2027-01-11', holiday }).reason, 'holidays_unknown')

  const known = { isHoliday: false, known: true }
  assert.equal(todayReliability(sample, { verifiedAt: '', isoDate: '2026-12-09', holiday: known }).reason, 'unverified')
  assert.equal(todayReliability(sample, { verifiedAt: '2026-04-01', isoDate: '2026-12-09', holiday: known }).reason, 'stale')
  assert.equal(todayReliability(null, { verifiedAt: '2026-12-01', isoDate: '2026-12-09', holiday: known }).reason, 'unstructured')

  const ok = todayReliability(sample, { verifiedAt: '2026-12-01', isoDate: '2026-12-09', holiday: known })
  assert.equal(ok.reliable, true)
  assert.deepEqual(openStatus(ok.plan, 10 * 60), { state: 'open', until: '13:30', closingSoon: false })
  assert.deepEqual(openStatus(ok.plan, 13 * 60 + 10), { state: 'open', until: '13:30', closingSoon: true })
  assert.deepEqual(openStatus(ok.plan, 15 * 60), { state: 'closed', next: '17:30' })
  assert.deepEqual(openStatus(ok.plan, 21 * 60), { state: 'closed_rest_of_day' })
})

test('los festivos locales de otro municipio no cuentan', () => {
  assert.deepEqual(holidays.localYears, [2026])
  assert.equal(holidays.items.some((item) => item.date === '2026-04-22'), false)
})

test('tabla semanal: agrupa días, marca cerrado y muestra temporadas', () => {
  const rows = weeklyRows(sample, 'visit', 'invierno')
  assert.deepEqual(rows.map((row) => row.label), ['Lunes a jueves', 'Viernes', 'Sábados, domingos y festivos'])
  const piedad = normalizeOpeningHours({ slots: [{ kind: 'visit', days: ['mon', 'tue', 'wed', 'thu', 'fri'], start: '11:00', end: '13:00' }] }).value
  const piedadRows = weeklyRows(piedad, 'visit')
  assert.equal(piedadRows.at(-1).label, 'Sábados y domingos')
  assert.equal(piedadRows.at(-1).closed, true)
  const seasons = displaySeasons(sample, '2026-12-08')
  assert.equal(seasons[0].id, 'invierno')
  assert.equal(seasons[0].active, true)
})

test('schema.org: solo la visita, comprobada y vigente', () => {
  const spec = openingHoursSpecification(sample, { verifiedAt: '2026-12-01', isoDate: '2026-12-08' })
  assert.equal(spec.length, 4)
  assert.equal(spec[0].validFrom, '2026-10-01')
  assert.equal(spec[0].validThrough, '2027-05-31')
  assert.ok(spec.some((item) => item.dayOfWeek.includes('https://schema.org/PublicHolidays')))
  assert.deepEqual(openingHoursSpecification(sample, { verifiedAt: '2025-01-01', isoDate: '2026-12-08' }), [])
})

test('HC-TEMPLOS-01: la transcripción propuesta valida sin errores (7 templos)', () => {
  assert.equal(STRUCTURED_TEMPLES.length, 7)
  for (const temple of STRUCTURED_TEMPLES) {
    const { value, errors } = normalizeOpeningHours(temple.hours)
    assert.deepEqual(errors, [], temple.slug)
    assert.ok(value.slots.length > 0, temple.slug)
  }
  for (const group of Object.values(PUBLIC_HOLIDAYS)) {
    assert.match(group.source, /^https:\/\//)
    for (const [date] of group.items) assert.match(date, /^\d{4}-\d{2}-\d{2}$/)
  }
  assert.equal(PUBLIC_HOLIDAYS.andalucia2026.items.length, 12)
  assert.equal(PUBLIC_HOLIDAYS.andalucia2027.items.length, 12)
})

test('Gran Poder el 8 de diciembre de 2026 (festivo): horario de festivos', () => {
  const granPoder = normalizeOpeningHours(STRUCTURED_TEMPLES.find((item) => item.slug === 'basilica-jesus-del-gran-poder').hours).value
  const plan = dayPlan(granPoder, { isoDate: '2026-12-08', holiday: { isHoliday: true, known: true } })
  assert.deepEqual(plan.kinds.visit.map((slot) => `${slot.start}–${slot.end}`), ['09:00–14:00', '17:30–21:00'])
  assert.deepEqual(plan.kinds.mass.map((slot) => slot.start), ['09:30', '11:00', '12:30', '13:30', '19:30', '20:30'])
  const thursday = dayPlan(granPoder, { isoDate: '2026-12-10', holiday: { isHoliday: false } })
  assert.equal(thursday.kinds.mass.some((slot) => slot.start === '18:30'), false)
  assert.match(granPoder.notes, /exposición del jueves/)
  const feria = dayPlan(granPoder, { isoDate: '2027-04-14', holiday: { isHoliday: true } })
  assert.ok(feria.holidayFallback.includes('mass'))
  assert.equal(feria.holidayFallback.includes('visit'), false)
})

test('El culto en el Sagrario y las misas en Coria no abren franjas de visita', () => {
  for (const slug of ['parroquia-sagrario-catedral-sevilla', 'parroquia-santa-maria-estrella-coria-del-rio']) {
    const { value } = normalizeOpeningHours(STRUCTURED_TEMPLES.find((item) => item.slug === slug).hours)
    const holiday = dayPlan(value, { isoDate: '2026-12-08', holiday: { isHoliday: true } })
    assert.deepEqual(holiday.kinds.visit, [])
    assert.deepEqual(openingHoursSpecification(value, { verifiedAt: '2026-12-08', isoDate: '2026-12-08' }), [])
    if (slug.includes('coria')) {
      assert.deepEqual(holiday.kinds.mass.map(({ start }) => start), ['12:00'])
      assert.equal(holiday.holidayFallback.includes('mass'), false)
    }
  }
})

test('«Hoy en el templo»: solo con datos fiables y lo esencial primero', async () => {
  const { templeTodaySummary } = await import('../lib/temple-hours.js')
  const known = buildHolidayPayload([
    { holiday_date: '2026-12-08', name: 'Inmaculada Concepción', scope: 'autonomico' },
    { holiday_date: '2026-06-04', name: 'Corpus', scope: 'local', municipality_id: 'sev' },
  ], { municipalityId: 'sev' })
  // 8/12/2026 a las 11:00 de Madrid (festivo, invierno): abierto hasta las 14:00.
  const open = templeTodaySummary({ hours: sample, holidays: known, verifiedAt: '2026-12-01', now: '2026-12-08T10:00:00Z' })
  assert.deepEqual(open.headline, { tone: 'open', label: 'Abierto ahora', detail: 'hasta las 14:00' })
  assert.deepEqual(open.extras, ['Próxima misa 11:00', 'Festivo'])
  // Besamanos (culto extraordinario) va por delante del estado.
  const special = templeTodaySummary({ hours: sample, holidays: known, verifiedAt: '2026-12-01', now: '2026-12-12T10:00:00Z' })
  assert.equal(special.headline.label, 'Hoy besamanos')
  assert.equal(special.headline.detail, '10:00–20:00')
  assert.match(special.extras[0], /^Abierto ahora/)
  // Sin festivos cargados, sin fecha o con datos antiguos: no se dice nada.
  assert.equal(templeTodaySummary({ hours: sample, holidays: null, verifiedAt: '2026-12-01', now: '2026-12-09T10:00:00Z' }), null)
  assert.equal(templeTodaySummary({ hours: sample, holidays: known, verifiedAt: '', now: '2026-12-09T10:00:00Z' }), null)
  assert.equal(templeTodaySummary({ hours: sample, holidays: known, verifiedAt: '2026-01-01', now: '2026-12-09T10:00:00Z' }), null)
  // Solo misas: la próxima misa; cuando ya no quedan, nada.
  const massesOnly = normalizeOpeningHours({ slots: [{ kind: 'mass', days: ['wed'], start: '20:00' }] }).value
  assert.equal(templeTodaySummary({ hours: massesOnly, holidays: known, verifiedAt: '2026-12-01', now: '2026-12-09T10:00:00Z' }).headline.label, 'Próxima misa 20:00')
  assert.equal(templeTodaySummary({ hours: massesOnly, holidays: known, verifiedAt: '2026-12-01', now: '2026-12-09T20:30:00Z' }), null)
})
