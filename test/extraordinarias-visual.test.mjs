import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  extraordinaryCountdown,
  extraordinaryDateTile,
  extraordinaryDateStatusLabel,
  extraordinarySchedulePending,
  extraordinaryUpcomingTag,
  extraordinaryKindBadge,
  extraordinaryTimeLine,
  musicContextLabel,
  pickExtraordinaryPhoto,
} from '../lib/extraordinary-visual.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Calendario visual de /extraordinarias (17/12/2026), en la línea de Vírgenes Coronadas.

test('foto: la de la salida, después la de la imagen y por último la de la hermandad', () => {
  const imageCover = { path: 'https://x/imagen.jpg', alt: 'Imagen', focusPosition: '40% 20%', credit: 'Fotografía · A' }
  const brotherhoodCover = { path: 'https://x/hermandad.jpg', alt: 'Hermandad' }
  assert.equal(pickExtraordinaryPhoto({ item: { heroImagePath: '/cartel.jpg', heroImageFit: 'contain' }, imageCover, brotherhoodCover }).fit, 'contain')
  assert.equal(pickExtraordinaryPhoto({ item: {}, imageCover, brotherhoodCover }).src, 'https://x/imagen.jpg')
  assert.equal(pickExtraordinaryPhoto({ item: {}, imageCover, brotherhoodCover }).focus, '40% 20%')
  assert.equal(pickExtraordinaryPhoto({ item: {}, brotherhoodCover }).src, 'https://x/hermandad.jpg')
  assert.equal(pickExtraordinaryPhoto({ item: {} }), null)
})

test('hoja de calendario: no pinta un día que no está documentado', () => {
  assert.deepEqual(extraordinaryDateTile({ date: '2027-02-15', datePrecision: 'day' }), { kind: 'day', month: 'feb', day: '15', year: '2027', label: '' })
  const month = extraordinaryDateTile({ date: '2027-05-01', datePrecision: 'month' })
  assert.equal(month.day, '—')
  assert.equal(month.label, 'Mayo de 2027 · día por concretar')
  assert.equal(extraordinaryDateTile({ date: '2028-01-01', datePrecision: 'year', year: 2028 }).day, '2028')
  assert.equal(extraordinaryDateTile({ date: '', datePrecision: 'day' }), null)
})

test('cuenta atrás y horario, sin horas sin confirmar', () => {
  assert.equal(extraordinaryCountdown(0), 'Es hoy')
  assert.equal(extraordinaryCountdown(1), 'Mañana')
  assert.equal(extraordinaryCountdown(60), 'Faltan 60 días')
  assert.equal(extraordinaryCountdown(-2), '')
  assert.equal(extraordinaryCountdown(null), '')
  assert.equal(extraordinaryTimeLine({ datePrecision: 'day', departureTime: '18:00', returnTime: '23:30' }), 'Salida 18:00 · Entrada 23:30')
  assert.equal(extraordinaryTimeLine({ datePrecision: 'day', confirmation: 'pending', departureTime: '18:00' }), 'Horario por confirmar')
  assert.equal(extraordinaryTimeLine({ datePrecision: 'month', departureTime: '18:00' }), '')
  assert.equal(extraordinaryKindBadge('coronacion'), 'Coronación')
  assert.equal(extraordinaryKindBadge('otra'), 'Extraordinaria')
})

test('la tarjeta destaca fecha, motivo y música con los colores de la hermandad', () => {
  const card = read('components/ExtraordinaryDirectory.js')
  assert.match(card, /'--x-primary': palette\.primario/)
  assert.match(card, /className=\{styles\.dateTile\}/)
  assert.match(card, /<span className=\{styles\.factLabel\}>Motivo<\/span>/)
  assert.match(card, /<span className=\{styles\.factLabel\}>Música<\/span>/)
  assert.match(card, /band\.href \? <Link href=\{band\.href\}/)
})

test('la página usa el calendario visual y vuelve al directorio si sus extras fallan', () => {
  const page = read('app/extraordinarias/page.js')
  assert.match(page, /getExtraordinaryCalendar\(\)/)
  assert.match(page, /\.catch\(/)
  const visuals = read('lib/supabase/extraordinary-visuals.js')
  // Lecturas por lotes, nunca una por tarjeta.
  assert.match(visuals, /loadPublicRowsInBatches\(brotherhoodIds/)
  assert.match(visuals, /getPublishedEntityCoverMediaMap\(\[\.\.\.imageIds, \.\.\.brotherhoodIds\]/)
  assert.match(visuals, /loadPublicRowsInBatches\(bandIds/)
})

test('el tramo genérico de la música no se repite en cada banda', () => {
  assert.equal(musicContextLabel('Acompañamiento musical'), '')
  assert.equal(musicContextLabel('Paso de palio'), 'Paso de palio')
})


test('la fecha confirmada no depende del horario de salida', () => {
  const confirmed = { isUpcoming: true, datePrecision: 'day', confirmation: 'confirmed' }
  const pending = { ...confirmed, confirmation: 'pending' }
  assert.equal(extraordinaryDateStatusLabel(confirmed), 'Fecha confirmada')
  assert.equal(extraordinarySchedulePending(confirmed), true)
  assert.equal(extraordinaryTimeLine(confirmed), 'Horario por confirmar')
  assert.equal(extraordinaryUpcomingTag(confirmed, '1 nov'), '1 nov · Horario por confirmar')
  assert.equal(extraordinaryDateStatusLabel(pending), 'Fecha por confirmar')
  assert.equal(extraordinaryUpcomingTag(pending, '7 feb'), '7 feb · Fecha por confirmar')
  assert.equal(extraordinarySchedulePending(pending), false)
  const timed = { ...confirmed, departureTime: '18:30' }
  assert.equal(extraordinarySchedulePending(timed), false)
  assert.equal(extraordinaryUpcomingTag(timed, '3 ene', true), 'Próxima · 3 ene · 18:30')
  assert.equal(extraordinaryUpcomingTag({ ...pending, departureTime: '18:30' }, '7 feb'), '7 feb · Fecha por confirmar')
  assert.equal(extraordinaryDateStatusLabel({ ...confirmed, datePrecision: 'month' }), 'Fecha por concretar')
  assert.equal(extraordinaryDateStatusLabel({ ...confirmed, isUpcoming: false }), '')
  assert.equal(extraordinaryTimeLine({ ...confirmed, isUpcoming: false }), '')
})

test('calendario y ficha aplican las mismas etiquetas de confirmación', () => {
  const card = read('components/ExtraordinaryDirectory.js')
  const detail = read('app/extraordinarias/[slug]/page.js')
  assert.match(card, /extraordinaryUpcomingTag\(outing, date, next\)/)
  assert.match(card, /extraordinaryDateStatusLabel\(outing\)/)
  assert.match(detail, /extraordinaryDateStatusLabel\(item\)/)
  assert.match(detail, /extraordinarySchedulePending\(item\)/)
})
