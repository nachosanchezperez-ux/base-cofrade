import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProvincialViaCrucis } from '../lib/via-crucis-province.js'

const today = '2026-12-18'
const province = { province: 'Sevilla', scope: 'province', eventStatus: 'announced' }
const council = {
  ...province, id: 'dos-hermanas-outing', title: 'Vía Crucis del Consejo de Hermandades de Dos Hermanas',
  municipality: 'Dos Hermanas', date: '2027-02-13', confirmation: 'confirmed', datePrecision: 'day',
  brotherhoodHref: '/hermandades/amargura-dos-hermanas',
}
const cult = {
  ...province, title: 'Vía Crucis Penitencial', devotionType: 'Culto',
  municipality: 'La Puebla de Cazalla', date: '2027-02-12', timeText: '20:30',
  brotherhoodHref: '/hermandades/jesus-nazareno-la-puebla-de-cazalla',
}
test('conserva cultos provinciales y salidas de consejo, sin inventar horas ni recorrido', () => {
  const rows = buildProvincialViaCrucis({ today, extraordinary: [council], devotions: [cult] })
  assert.deepEqual(rows.map(({ municipality, classification, confirmed, time, route }) =>
    [municipality, classification, confirmed, time, route]),
  [['La Puebla de Cazalla', '', true, '20:30', ''], ['Dos Hermanas', 'Consejo', true, '', '']])
})
test('distingue referencias y no incluye capital, otra provincia, actos vencidos, suspendidos o ajenos', () => {
  const ordinary = { ...province, title: 'Vía Crucis de Humildad y Paciencia', date: '2027-03-22',
    confirmation: 'pending', datePrecision: 'day', municipality: 'Osuna', departureTime: '20:00' }
  const rows = buildProvincialViaCrucis({ today, ordinary: [ordinary], devotions: [
    { ...cult, municipality: 'Sevilla', scope: 'capital' },
    { ...cult, province: 'Cádiz' },
    { ...cult, date: '2026-12-17' },
    { ...cult, eventStatus: 'suspended' },
    { ...cult, title: 'Concierto en el Vía Crucis' },
  ] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].confirmed, false)
  assert.equal(rows[0].time, '')
})
test('deduplica una misma convocatoria canónica y prefiere la propia convocatoria fechada', () => {
  const duplicate = { ...council, confirmation: 'pending' }
  assert.equal(buildProvincialViaCrucis({ today, extraordinary: [duplicate, council] }).length, 1)
  assert.equal(buildProvincialViaCrucis({ today, extraordinary: [duplicate, council] })[0].confirmed, true)
})

const utrera = {
  ...council, id: 'utrera-outing', title: 'Vía Crucis del Consejo de Hermandades de Utrera',
  municipality: 'Utrera', date: '2027-02-15', brotherhoodHref: '/hermandades/gitanos-de-utrera-utrera',
  destination: 'Parroquia de Santiago el Mayor', departureTime: '20:00',
}
const utreraCult = {
  ...province, id: 'utrera-cult', title: 'Solemne Vía Crucis del Consejo de Utrera',
  municipality: utrera.municipality, date: utrera.date, brotherhoodHref: utrera.brotherhoodHref,
  place: utrera.destination, timeText: '20:00 h',
}

test('reúne variantes del Consejo cuando coinciden día, municipio, hermandad y sede, sin conflicto horario', () => {
  const rows = buildProvincialViaCrucis({ today, extraordinary: [utrera], devotions: [utreraCult] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].classification, 'Consejo')
  assert.equal(rows[0].title, utrera.title)
})

test('no confunde actos distintos ni atribuye un culto genérico a la hermandad de su ficha', () => {
  for (const [changes, classification] of [
    [{ title: 'Vía Crucis del Santísimo Cristo de la Buena Muerte' }, ''],
    [{ title: 'Vía Crucis de la Hermandad de los Gitanos' }, 'Hermandad'],
    [{ place: 'Capilla de la Hermandad' }, 'Consejo'],
    [{ place: '' }, 'Consejo'],
    [{ timeText: '17:00 h' }, 'Consejo'],
    [{ brotherhoodHref: '/hermandades/otro-organizador' }, 'Consejo'],
    [{ title: 'Vía Crucis del Consejo: traslado de vuelta' }, 'Consejo'],
  ]) {
    const rows = buildProvincialViaCrucis({ today, extraordinary: [utrera], devotions: [{ ...utreraCult, ...changes }] })
    assert.equal(rows.length, 2, JSON.stringify(changes))
    assert.equal(rows.find((row) => row.isCult).classification, classification)
  }
})

test('conserva ambas fichas si la sede no está registrada y no inventa quién organiza', () => {
  const rows = buildProvincialViaCrucis({ today,
    extraordinary: [{ ...utrera, destination: '', departureTime: '' }],
    devotions: [{ ...utreraCult, place: '', timeText: '' }],
  })
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((row) => row.classification), ['Consejo', 'Consejo'])
})

test('no oculta actos distintos si un registro del Consejo puede encajar con varios', () => {
  const rows = buildProvincialViaCrucis({ today,
    extraordinary: [{ ...utrera, departureTime: '' }],
    devotions: [utreraCult, { ...utreraCult, id: 'otro-culto', timeText: '17:00' }],
  })
  assert.equal(rows.length, 3)
})

test('La sección provincial de vía crucis figura en el sitemap', async () => {
  const { readFileSync } = await import('node:fs')
  const sitemap = readFileSync(new URL('../app/sitemap.js', import.meta.url), 'utf8')
  assert.match(sitemap, /absoluteUrl\('\/agenda-cofrade\/via-crucis'\)/)
})
