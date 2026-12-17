import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  buildVirgenesCoronadas,
  classifyCoronation,
  coronationBands,
  coronationDateLabel,
  coronationYear,
  daysUntil,
  isCoronationProcess,
} from '../lib/virgenes-coronadas.js'

const root = new URL('../', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')

test('clasifica los tipos de coronación cargados hoy, con o sin mayúsculas', () => {
  assert.equal(classifyCoronation({ event_type: 'Coronación Canónica' }).key, 'canonica')
  assert.equal(classifyCoronation({ event_type: 'Coronación canónica' }).key, 'canonica')
  assert.equal(classifyCoronation({ event_type: 'Coronación pontificia' }).key, 'pontificia')
  assert.equal(classifyCoronation({ event_type: 'Coronación litúrgica' }).key, 'liturgica')
  assert.equal(classifyCoronation({ event_type: 'Reconocimiento canónico de coronación' }).key, 'reconocimiento')
  // Tipo genérico: decide el nombre del acontecimiento.
  assert.equal(classifyCoronation({ event_type: 'Coronación', name: 'Imposición de la corona de María Santísima de la Caridad' }).key, 'liturgica')
  assert.equal(classifyCoronation({ event_type: 'Coronación', name: 'Reconocimiento canónico de la coronación de María Santísima de la Caridad' }).key, 'reconocimiento')
  assert.equal(classifyCoronation({ event_type: 'Coronación', name: 'Coronación Canónica de Nuestra Señora del Amparo' }).key, 'canonica')
  assert.equal(classifyCoronation({ event_type: 'Coronación canónica', name: 'Coronación pontificia de la Virgen del Castillo de Lebrija' }).key, 'pontificia')
})

test('no cuenta como coronación un breve, un expediente o el inicio del proceso', () => {
  assert.equal(classifyCoronation({ event_type: 'Coronación', name: 'Breve Pontificio para la Coronación Canónica' }), null)
  assert.equal(classifyCoronation({ event_type: 'Coronación canónica', name: 'Inicio del proceso de coronación canónica de la Virgen de la Piedad' }), null)
  assert.equal(classifyCoronation({ event_type: 'Hito histórico', name: 'Coronación de la Virgen' }), null)
})

test('fecha legible sin inventar el día cuando solo consta el año', () => {
  assert.equal(coronationDateLabel({ event_date: '1964-05-31', event_date_text: '31 de mayo de 1964' }), '31 de mayo de 1964')
  assert.equal(coronationDateLabel({ event_date: null, event_date_text: '2005' }), '2005')
  assert.equal(coronationDateLabel({ event_date: '2006-01-01', event_date_text: '2006' }), '2006')
  assert.equal(coronationYear({ event_date: null, event_date_text: 'Agosto de 2011' }), 2011)
})

const images = new Map([
  ['mercedes', { name: 'Nuestra Señora de las Mercedes Coronada', slug: 'mercedes-genoveva', cover: null }],
  ['macarena', { name: 'María Santísima de la Esperanza Macarena', slug: 'esperanza-macarena', cover: { path: 'https://x.supabase.co/m.jpg' } }],
  ['amparo', { name: 'Nuestra Señora del Amparo', slug: 'amparo', cover: null }],
  ['valle', { name: 'Nuestra Señora del Valle Coronada', slug: 'valle-ecija', cover: null }],
  ['utrera', { name: 'Nuestra Señora de las Angustias', slug: 'angustias-utrera', cover: null }],
  ['olivares', { name: 'Santa María de las Nieves', slug: 'nieves-olivares', published: false, cover: null }],
])
const brotherhoods = new Map([
  ['b-genoveva', { name: 'Santa Genoveva', slug: 'santa-genoveva', municipalityId: 'sev', crest: '/escudos/sg.png', palette: { primario: '#2a3d6b', oscuro: '#161f38' }, cover: null }],
  ['b-macarena', { name: 'La Macarena', slug: 'macarena', municipalityId: 'sev', crest: '', palette: null, cover: null }],
  ['b-amparo', { name: 'El Amparo', slug: 'amparo-sevilla', municipalityId: 'sev', crest: '', palette: null, cover: null }],
  ['b-valle', { name: 'Virgen del Valle de Écija', slug: 'valle', municipalityId: 'eci', crest: '', palette: null, cover: null }],
])
const agents = new Map([
  ['bueno', { id: 'bueno', name: 'José María Bueno Monreal', slug: 'jose-maria-bueno-monreal', published: true }],
  ['amigo', { id: 'amigo', name: 'Carlos Amigo Vallejo', slug: 'carlos-amigo-vallejo', published: true }],
  ['saiz', { id: 'saiz', name: 'José Ángel Saiz Meneses', slug: 'jose-angel-saiz-meneses', published: false }],
])
const municipalities = new Map([['sev', 'Sevilla'], ['eci', 'Écija']])

const events = [
  { entity_id: 'e1', name: 'Coronación litúrgica de las Mercedes', event_type: 'Coronación litúrgica', event_date: '1972-09-23', event_date_text: '23 de septiembre de 1972', event_status: 'held', brotherhood_entity_id: 'b-genoveva' },
  { entity_id: 'e2', name: 'Reconocimiento canónico', event_type: 'Reconocimiento canónico de coronación', event_date: '1997-08-15', event_date_text: '15 de agosto de 1997', event_status: 'held', brotherhood_entity_id: 'b-genoveva' },
  { entity_id: 'e3', name: 'Coronación canónica de la Esperanza Macarena', event_type: 'Coronación canónica', event_date: '1964-05-31', event_date_text: '31 de mayo de 1964', event_status: 'held', brotherhood_entity_id: 'b-macarena' },
  { entity_id: 'e4', name: 'Coronación Canónica de Nuestra Señora del Amparo', event_type: 'Coronación canónica', event_date: '2026-11-08', event_status: 'announced', brotherhood_entity_id: 'b-amparo' },
  { entity_id: 'e5', name: 'Coronación Canónica de Nuestra Señora del Valle', event_type: 'Coronación Canónica', event_date: '1999-09-08', event_status: 'held', brotherhood_entity_id: 'b-valle', municipality_id: 'eci' },
  { entity_id: 'e6', name: 'Breve Pontificio para la Coronación Canónica', event_type: 'Coronación', event_date: '1970-11-15', event_status: 'held', brotherhood_entity_id: 'b-valle' },
  { entity_id: 'e8', name: 'Coronación canónica de las Angustias', event_type: 'Coronación canónica', event_date: '2026-10-03', event_status: 'announced', brotherhood_entity_id: 'b-valle' },
  { entity_id: 'e9', name: 'Coronación canónica de las Nieves', event_type: 'Coronación canónica', event_date: '2028-04-29', event_status: 'announced', brotherhood_entity_id: 'b-valle' },
  { entity_id: 'e7', name: 'Coronación sin imagen enlazada', event_type: 'Coronación canónica', event_date: '2001-01-01', event_status: 'held' },
]
const links = new Map([
  ['e1', { imageId: 'mercedes', officiants: [{ id: 'bueno' }] }],
  ['e2', { imageId: 'mercedes', officiants: [{ id: 'amigo' }] }],
  ['e3', { imageId: 'macarena', officiants: [{ id: 'bueno' }] }],
  ['e4', { imageId: 'amparo', officiants: [{ id: 'saiz' }] }],
  ['e5', { imageId: 'valle', officiants: [{ id: 'amigo' }] }],
  ['e6', { imageId: 'valle', officiants: [] }],
  ['e8', { imageId: 'utrera', officiants: [{ id: 'saiz' }] }],
  ['e9', { imageId: 'olivares', officiants: [{ id: 'saiz' }] }],
])

const result = buildVirgenesCoronadas({ events, links, images, brotherhoods, agents, municipalities, today: '2026-11-07' })

test('agrupa por imagen: litúrgica y reconocimiento canónico en la misma tarjeta', () => {
  const mercedes = result.crowned.find((item) => item.id === 'mercedes')
  assert.deepEqual(mercedes.acts.map((act) => act.kind), ['liturgica', 'reconocimiento'])
  assert.equal(mercedes.kindLabel, 'Canónica')
  assert.equal(mercedes.year, 1997)
  assert.deepEqual(mercedes.officiants.map((officiant) => officiant.name), ['José María Bueno Monreal', 'Carlos Amigo Vallejo'])
  assert.equal(mercedes.officiants[0].href, '/autores/jose-maria-bueno-monreal')
  assert.equal(mercedes.crest, '/escudos/sg.png')
  assert.equal(mercedes.brotherhood.href, '/hermandades/santa-genoveva')
})

test('el breve no suma un acto y lo que no tiene imagen no aparece', () => {
  const valle = result.crowned.find((item) => item.id === 'valle')
  assert.equal(valle.acts.length, 1)
  assert.equal(valle.municipality, 'Écija')
  assert.equal(result.crowned.filter((item) => item.acts.every((act) => act.status === 'held')).length, 3)
})

test('la coronación anunciada va aparte y su prelado sin ficha publicada no enlaza', () => {
  assert.deepEqual(result.upcoming.map((item) => item.id), ['amparo', 'olivares'])
  assert.equal(result.upcoming[0].acts[0].officiants[0].href, '')
  assert.ok(!result.crowned.some((item) => item.id === 'amparo'))
})

test('ordena de la más reciente a la primera y prepara filtros y cifras', () => {
  assert.deepEqual(result.crowned.map((item) => item.id), ['utrera', 'valle', 'mercedes', 'macarena'])
  assert.deepEqual(result.filters.municipalities.map((option) => option.value), ['Sevilla', 'Écija'])
  assert.equal(result.filters.officiants[0].name, 'Carlos Amigo Vallejo')
  assert.equal(result.filters.officiants[0].count, 2)
  assert.deepEqual(result.stats, { count: 4, municipalityCount: 2, firstYear: 1964, lastYear: 2026 })
})

test('la página está en el sitemap y enlazada desde el directorio de imágenes', async () => {
  const [sitemap, images, page] = await Promise.all([
    read('app/sitemap.js'),
    read('app/imagenes/page.js'),
    read('app/virgenes-coronadas/page.js'),
  ])
  assert.match(sitemap, /absoluteUrl\('\/virgenes-coronadas'\)/)
  assert.match(images, /href="\/virgenes-coronadas"/)
  assert.match(page, /alternates: \{ canonical: VIRGENES_CORONADAS_PATH \}/)
})

test('anunciada con fecha pasada y sin confirmar: no se da por hecha ni sale como próxima', () => {
  const utrera = result.crowned.find((item) => item.id === 'utrera')
  assert.equal(utrera.acts[0].status, 'unconfirmed')
  assert.equal(utrera.isUpcoming, false)
})

test('una imagen con la ficha en revisión se muestra sin enlace', () => {
  const olivares = result.upcoming.find((item) => item.id === 'olivares')
  assert.equal(olivares.href, '')
  assert.equal(olivares.year, 2028)
  assert.equal(olivares.acts[0].status, 'upcoming')
})

test('cancelar, suspender o aplazar no convierte una coronación en celebrada ni próxima', () => {
  for (const event_status of ['cancelled', 'suspended', 'postponed']) {
    for (const event_date of ['2026-11-01', '2026-11-15']) {
      const result = buildVirgenesCoronadas({ events: [{ ...events[3], event_status, event_date }], links, images, today: '2026-11-08' })
      assert.deepEqual(result.upcoming, [])
      assert.deepEqual(result.crowned, [])
      assert.equal(result.stats.count, 0)
    }
  }
})

test('una reprogramación solo es próxima con nueva fecha vigente y nunca se presume celebrada', () => {
  for (const [event_date, expected] of [['2026-11-15', 'upcoming'], ['2026-11-01', 'unconfirmed'], [null, 'unconfirmed']]) {
    const result = buildVirgenesCoronadas({ events: [{ ...events[3], event_status: 'rescheduled', event_date }], links, images, today: '2026-11-08' })
    const item = [...result.upcoming, ...result.crowned][0]
    assert.equal(item.acts[0].status, expected)
    assert.equal(item.isUpcoming, expected === 'upcoming')
  }
})

test('el reconocimiento aplazado no sustituye una coronación litúrgica ya celebrada', () => {
  const result = buildVirgenesCoronadas({ events: [events[0], { ...events[1], event_status: 'postponed', event_date: '2026-11-15' }], links, images, today: '2026-11-08' })
  assert.equal(result.crowned[0].kind, 'liturgica')
  assert.equal(result.crowned[0].year, 1972)
  assert.equal(result.crowned[0].acts[1].status, 'postponed')
  assert.equal(result.upcoming.length, 0)
})

test('música de la coronación: salidas de su hermandad junto al acto, sin repetir banda', () => {
  const gerena = { id: 'b-gerena', name: 'Banda Municipal de Música de Gerena', href: '/bandas/gerena' }
  const outings = [
    { date: '2026-09-12', title: 'María Santísima de la Sangre', character: 'extraordinary', bands: [
      gerena,
      { id: '', name: 'Grupo de Cámara “SACRA”', href: '' },
      gerena,
    ] },
    // Procesión de alabanzas días después: cuenta por su título.
    { date: '2026-09-19', title: 'Procesión de alabanzas de la Coronación', character: 'ordinary', bands: [
      { id: 'b-otra', name: 'Otra banda', href: '/bandas/otra' },
    ] },
    // Salida ordinaria cercana que no es de la coronación: no cuenta.
    { date: '2026-09-13', title: 'Procesión de Gloria 2026', character: 'ordinary', bands: [{ id: 'b-x', name: 'Ajena', href: '' }] },
    // Fuera de la ventana (más de ocho días después): no cuenta.
    { date: '2026-09-25', title: 'Coronación · aniversario', character: 'extraordinary', bands: [{ id: 'b-y', name: 'Lejana', href: '' }] },
  ]
  assert.deepEqual(coronationBands('2026-09-12', outings).map((band) => band.name), [
    'Banda Municipal de Música de Gerena',
    'Grupo de Cámara “SACRA”',
    'Otra banda',
  ])
  // Sin día exacto (solo año) no se atribuye música.
  assert.deepEqual(coronationBands('', outings), [])
})

test('cada acto lleva la música de las salidas de su hermandad', () => {
  const data = buildVirgenesCoronadas({
    events: [{ entity_id: 'e1', event_type: 'Coronación canónica', event_date: '2026-09-12', event_status: 'held', brotherhood_entity_id: 'h1', name: 'Coronación' }],
    links: new Map([['e1', { imageId: 'i1', officiants: [] }]]),
    images: new Map([['i1', { name: 'María Santísima de la Sangre', slug: 'sangre', published: true }]]),
    brotherhoods: new Map([['h1', { name: 'Gerena', slug: 'gerena' }]]),
    outings: new Map([['h1', [{ date: '2026-09-12', title: 'Sangre', character: 'extraordinary', bands: [{ id: 'b', name: 'Banda Municipal', href: '/bandas/b' }] }]]]),
    today: '2026-11-15',
  })
  assert.deepEqual(data.crowned[0].acts[0].bands, [{ name: 'Banda Municipal', href: '/bandas/b' }])
})

test('la tarjeta y la página muestran la música del acto', async () => {
  const card = await read('components/CoronadaCard.js')
  assert.match(card, /function Bands/)
  assert.match(card, /<Bands bands=\{act\.bands\} \/>/)
  const page = await read('app/virgenes-coronadas/page.js')
  assert.match(page, /bands: act\.bands \|\| \[\]/)
})

test('en móvil la tarjeta va en fila y los títulos no los pisa la tipografía global', async () => {
  const css = await read('components/CoronadasExplorer.module.css')
  assert.match(css, /@media \(max-width: 719px\)[\s\S]*?\.card \{[\s\S]*?grid-template-columns: 104px minmax\(0, 1fr\)/)
  const page = await read('app/virgenes-coronadas/virgenes-coronadas.module.css')
  assert.match(page, /:global\(#hc-app\) \.page:not\(:global\(#hc-panel\)\) \.upcoming h2/)
})

test('el expediente abierto no es coronación, pero sitúa a la imagen en el camino', () => {
  assert.equal(isCoronationProcess({ event_type: 'Inicio de expediente de coronación' }), true)
  assert.equal(isCoronationProcess({ event_type: 'Coronación canónica', name: 'Inicio del proceso de coronación canónica de la Virgen de la Piedad' }), true)
  assert.equal(isCoronationProcess({ event_type: 'Coronación', name: 'Breve Pontificio para la Coronación Canónica' }), false)
  assert.equal(isCoronationProcess({ event_type: 'Coronación canónica', name: 'Coronación canónica del Amparo' }), false)

  const process = buildVirgenesCoronadas({
    events: [
      { entity_id: 'p1', name: 'Apertura del expediente de coronación canónica de la Inmaculada', event_type: 'Inicio de expediente de coronación', event_date: '2026-12-07', event_date_text: '7 de diciembre de 2026', event_status: 'held' },
      { entity_id: 'p2', name: 'Inicio del expediente del Amparo', event_type: 'Inicio de expediente de coronación', event_date: '2024-11-15', event_status: 'held' },
      { entity_id: 'c2', name: 'Coronación canónica del Amparo', event_type: 'Coronación canónica', event_date: '2027-11-08', event_date_text: '8 de noviembre de 2027', event_status: 'announced' },
      { entity_id: 'p3', name: 'Inicio del expediente de las Mercedes', event_type: 'Inicio de expediente de coronación', event_date: '1990-01-01', event_status: 'held' },
      { entity_id: 'c3', name: 'Coronación canónica de las Mercedes', event_type: 'Coronación canónica', event_date: '1997-08-15', event_status: 'held' },
    ],
    links: new Map([
      ['p1', { imageId: 'inmaculada', officiants: [] }],
      ['p2', { imageId: 'amparo', officiants: [] }],
      ['c2', { imageId: 'amparo', officiants: [{ id: 'saiz' }] }],
      ['p3', { imageId: 'mercedes', officiants: [] }],
      ['c3', { imageId: 'mercedes', officiants: [{ id: 'amigo' }] }],
    ]),
    images: new Map([...images, ['inmaculada', { name: 'Inmaculada Concepción', slug: 'inmaculada-moron', cover: null }]]),
    agents,
    today: '2026-12-17',
  })
  // Sin coronación anunciada: «Camino de la coronación», fuera de las cifras.
  assert.deepEqual(process.inProcess.map((item) => item.id), ['inmaculada'])
  assert.equal(process.inProcess[0].isInProcess, true)
  assert.equal(process.inProcess[0].acts[0].status, 'process')
  assert.equal(process.inProcess[0].year, 2026)
  assert.equal(process.stats.count, 1)
  // Con fecha anunciada pasa a «Próximas» y conserva el expediente a la vista.
  assert.deepEqual(process.upcoming.map((item) => item.id), ['amparo'])
  assert.deepEqual(process.upcoming[0].acts.map((act) => act.kind), ['tramite', 'canonica'])
  assert.equal(process.upcoming[0].kind, 'canonica')
  assert.equal(process.upcoming[0].acts[1].daysLeft, 326)
  // Ya coronada: el expediente es historia y no se repite en la tarjeta.
  assert.deepEqual(process.crowned.find((item) => item.id === 'mercedes').acts.map((act) => act.kind), ['canonica'])
})

test('la cuenta atrás solo existe con día exacto y fecha por llegar', () => {
  assert.equal(daysUntil('2027-07-03', '2026-12-17'), 198)
  assert.equal(daysUntil('2026-12-17', '2026-12-17'), 0)
  assert.equal(daysUntil('2026-12-16', '2026-12-17'), null)
  assert.equal(daysUntil('', '2026-12-17'), null)
})

test('la tarjeta destaca la fecha de la coronación prevista con hoja de calendario', async () => {
  const card = await read('components/CoronadaCard.js')
  assert.match(card, /className=\{styles\.dateTile\}/)
  assert.match(card, /className=\{styles\.countdown\}/)
  assert.match(card, /Fecha de la coronación: <strong>por anunciar<\/strong>/)
  const page = await read('app/virgenes-coronadas/page.js')
  assert.match(page, /Camino de la coronación/)
  assert.match(page, /daysLeft: act\.daysLeft \?\? null/)
})

test('el cabildo convocado para aprobar la propuesta también abre el camino, rotulado como tal', async () => {
  const { coronationProcessLabel } = await import('../lib/virgenes-coronadas.js')
  const cabildo = { event_type: 'Cabildo de propuesta de coronación', name: 'Cabildo general extraordinario para aprobar la propuesta de coronación canónica de Santa María de Consolación', event_status: 'announced' }
  assert.equal(classifyCoronation(cabildo), null)
  assert.equal(isCoronationProcess(cabildo), true)
  assert.equal(coronationProcessLabel(cabildo), 'Cabildo de la propuesta · convocado')
  assert.equal(coronationProcessLabel({ ...cabildo, event_status: 'held' }), 'Cabildo de la propuesta')
  assert.equal(coronationProcessLabel({ event_type: 'Inicio de expediente de coronación', event_status: 'held' }), 'Inicio del trámite')

  const result = buildVirgenesCoronadas({
    events: [{ entity_id: 'k1', ...cabildo, event_date: '2027-02-18', event_date_text: '18 de febrero de 2027' }],
    links: new Map([['k1', { imageId: 'consolacion', officiants: [] }]]),
    images: new Map([['consolacion', { name: 'Santa María de Consolación Madre de la Iglesia', slug: 'consolacion-sed', cover: null }]]),
    today: '2026-12-17',
  })
  assert.deepEqual(result.inProcess.map((item) => item.id), ['consolacion'])
  assert.equal(result.inProcess[0].acts[0].label, 'Cabildo de la propuesta · convocado')
  assert.equal(result.stats.count, 0)
  // Rechazada en cabildo (acto cancelado): sale del camino.
  const rejected = buildVirgenesCoronadas({
    events: [{ entity_id: 'k1', ...cabildo, event_status: 'cancelled', event_date: '2027-02-18' }],
    links: new Map([['k1', { imageId: 'consolacion', officiants: [] }]]),
    images: new Map([['consolacion', { name: 'Santa María de Consolación', slug: 'consolacion-sed', cover: null }]]),
    today: '2026-12-17',
  })
  assert.equal(rejected.inProcess.length, 0)
})
