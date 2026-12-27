import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  cortejoOpening,
  cortejoTitle,
  crossGuideSummary,
  insigniaCard,
  isInsigniaPiece,
  placeInsignias,
  splitCortejos,
} from '../lib/processional-cortejo.js'
import { crossGuideCardData } from '../lib/brotherhood-cross-guide.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// HC-CORTEJO-VISUAL-01 · «En la calle» como el cortejo real, también en el
// Programa de Mano. Casos con los datos reales del 09/12/2026.

// El Amor: dos estaciones de penitencia el Domingo de Ramos de 2026; cada una
// enlaza las imágenes que lleva (outing_entities).
const amorSteps = [
  { id: 'entrada', nombre: 'Paso de la Sagrada Entrada en Jerusalén', imagenes: ['senor-entrada'] },
  { id: 'cristo', nombre: 'Paso del Santísimo Cristo del Amor', imagenes: ['cristo-amor'] },
  { id: 'palio', nombre: 'Paso de palio de Nuestra Señora del Socorro', imagenes: ['socorro'] },
]
const amorOutings = [
  { id: 'o-borriquita', tipo: 'Estación de penitencia', nombre: 'La Borriquita · Estación de Penitencia 2026', fecha: '2026-03-29', hora: '14:15', imagenIds: ['senor-entrada'] },
  { id: 'o-amor', tipo: 'Estación de penitencia', nombre: 'El Amor · Estación de Penitencia 2026', fecha: '2026-03-29', hora: '20:15', imagenIds: ['cristo-amor', 'socorro'] },
  // 2027 aún sin imágenes enlazadas: no cuenta.
  { id: 'o-2027', tipo: 'Estación de penitencia', nombre: 'Estación de penitencia del Amor · Domingo de Ramos 2027', fecha: '2027-03-21', imagenIds: [] },
]

test('El Amor: la Borriquita con Cruz de Guía y el Amor con cruz alzada', () => {
  const cortejos = splitCortejos({ steps: amorSteps, outings: amorOutings, brotherhoodName: 'Hermandad del Amor', brotherhoodSlug: 'hermandad-del-amor' })
  assert.deepEqual(cortejos.map((cortejo) => [cortejo.title, cortejo.time, cortejo.year, cortejo.main, cortejo.opening, cortejo.steps.map((step) => step.id)]), [
    ['La Borriquita', '14:15', '2026', false, 'cruz-de-guia', ['entrada']],
    ['El Amor', '20:15', '2026', true, 'cruz-alzada', ['cristo', 'palio']],
  ])
})

test('apertura compartida entre ficha y programa, sin extender la excepción a otras Hermandades', () => {
  assert.equal(cortejoOpening('hermandad-del-amor', 'borriquita'), 'cruz-de-guia')
  assert.equal(cortejoOpening('hermandad-del-amor', 'amor'), 'cruz-alzada')
  assert.equal(cortejoOpening('otra-hermandad', 'Borriquita'), null)
  assert.equal(cortejoOpening('hermandad-del-amor', ''), null)
})

test('sin dos salidas el mismo día, o si un paso no se puede asignar, un único cortejo', () => {
  const valle = [{ id: 'a', nombre: 'Coronación de Espinas', imagenes: ['x'] }, { id: 'b', nombre: 'Jesús con la Cruz', imagenes: ['y'] }]
  assert.equal(splitCortejos({ steps: valle, outings: [{ id: 'o', tipo: 'Estación de penitencia', fecha: '2026-04-02', imagenIds: ['x', 'y'] }] }).length, 1)
  // Un paso que no está en ninguna salida: no se adivina.
  const dudoso = [...amorSteps, { id: 'otro', nombre: 'Paso sin imágenes enlazadas', imagenes: ['nada'] }]
  assert.equal(splitCortejos({ steps: dudoso, outings: amorOutings }).length, 1)
  // Extraordinarias fuera.
  const extraordinary = amorOutings.map((outing) => ({ ...outing, caracter: 'Extraordinaria' }))
  assert.equal(splitCortejos({ steps: amorSteps, outings: extraordinary }).length, 1)
  assert.equal(cortejoTitle('Estación de Penitencia 2026'), '')
})

test('insignias: la Trinidad coloca el Guion Sacramental y el relicario en el cortejo del Sagrado Decreto', () => {
  const steps = [
    { id: 'decreto', nombre: 'Paso del Sagrado Decreto de la Santísima Trinidad' },
    { id: 'llagas', nombre: 'Paso del Santísimo Cristo de las Cinco Llagas' },
    { id: 'palio', nombre: 'Paso de palio de la Esperanza Coronada' },
  ]
  const pieces = [
    { id: 'cruz', nombre: 'Cruz de Guía de la Hermandad de la Trinidad', tipo: 'Cruz de Guía', uso: 'Abre la estación de penitencia.' },
    { id: 'guion', nombre: 'Guion Sacramental de la Hermandad de la Trinidad', tipo: 'Guion Sacramental', uso: 'Procesiona en el cortejo del Sagrado Decreto.', orden: 20 },
    { id: 'relicario', nombre: 'Relicario procesional de San Juan Bosco', tipo: 'Relicario', uso: 'Procesiona desde 2008 en el cortejo del Sagrado Decreto.', orden: 30 },
  ]
  const placed = placeInsignias(pieces, steps)
  assert.deepEqual(placed.byStep.decreto.map((piece) => piece.id), ['guion', 'relicario'])
  assert.deepEqual(placed.unplaced, [])
})

test('insignias: sin cortejo documentado van aparte; ni la Cruz de Guía ni mantos ni coplas', () => {
  const valle = [{ id: 'relicario', nombre: 'Relicario-ostensorio de la Santa Espina', tipo: 'Relicario / ostensorio', uso: 'Culto en mayo, veneración en noviembre e integración en el cortejo del Jueves Santo.' }]
  assert.deepEqual(placeInsignias(valle, [{ id: 'a', nombre: 'Paso de la Coronación de Espinas' }]).unplaced.map((piece) => piece.id), ['relicario'])
  assert.equal(isInsigniaPiece({ id: 'c', nombre: 'Cruz de Guía de la Macarena', tipo: 'Cruz de Guía' }), false)
  assert.equal(isInsigniaPiece({ id: 'm', nombre: 'Manto de Tisú de la Esperanza Macarena', tipo: 'Manto' }), false)
  assert.equal(isInsigniaPiece({ id: 'p', nombre: 'Plegaria a la Virgen de la Encarnación', tipo: 'Copla' }), false)
  assert.equal(isInsigniaPiece({ id: 'k', nombre: 'Canastilla del Santísimo Cristo del Amor', tipo: 'Paso procesional' }), false)
  assert.equal(isInsigniaPiece({ id: 's', nombre: 'Senatus', tipo: 'Insignia' }), true)
  assert.equal(isInsigniaPiece({ id: 'b', nombre: 'Banderín', tipo: 'Banderín', actual: false }), false)
})

test('tarjeta de insignia: autor de la pieza y crédito de la foto, por separado', () => {
  const card = insigniaCard({
    id: 'g', slug: 'guion-trinidad', nombre: 'Guion Sacramental', tipo: 'Guion Sacramental', fecha: '1950',
    agentes: [{ nombre: 'Taller de orfebrería', intervencion: 'Ejecución' }, { nombre: 'Restaurador', intervencion: 'Restauración' }],
    imagen: { src: '/guion.png', alt: 'Guion', autor: 'Fotógrafo' },
  })
  assert.equal(card.meta, 'Taller de orfebrería · 1950')
  assert.deepEqual(card.photo, { path: '/guion.png', alt: 'Guion', credit: 'Fotógrafo' })
  assert.equal(card.anchor, '#pieza-guion-trinidad')
})

test('programa: una línea con la pieza de la Cruz de Guía', () => {
  const macarena = crossGuideCardData({ id: 'c', fecha: '1955', materiales: 'Plata', agentes: [
    { id: 'a', nombre: 'Manuel Seco Velasco', intervencion: 'Ejecución' },
    { id: 'b', nombre: 'Manuel Romero Roldán', intervencion: 'Diseño' },
  ] })
  assert.equal(crossGuideSummary(macarena), 'Autor: Manuel Seco Velasco · diseño de Manuel Romero Roldán · 1955 · Plata')
  assert.equal(crossGuideSummary(crossGuideCardData({ id: 'x', fecha: '1955' })), '1955')
  assert.equal(crossGuideSummary(null), '')
})

test('ficha: orden natural, un lápiz por elemento y nunca en la cabecera', () => {
  const component = read('components/BrotherhoodChapterProcession.js')
  // Cruz de Guía (o su marca en el segundo cortejo) → insignias sin puesto → nazarenos → insignias del paso → paso.
  const order = ['<CrossGuide music={crossGuide}', '<CrossMarker />', '<Insignias items={unplaced} unplaced', '<Nazarenes key={habit.id}', '<Insignias items={placed[step.id] || []}', '<Step step={step}']
  const positions = order.map((needle) => component.indexOf(needle))
  assert.ok(positions.every((position) => position > 0), positions.join(','))
  assert.deepEqual([...positions].sort((a, b) => a - b), positions)
  for (const kind of ['crossGuide', 'habit', 'piece', 'step']) assert.match(component, new RegExp(`<FrontPhotoEdit kind="${kind}"`))
  // Al público, sin foto, ningún hueco vacío: el «Añadir foto» solo existe con sesión (FrontPhotoEdit).
  assert.match(component, /\{item\.photo\?\.path \? <span className=\{styles\.insigniaThumb\}>/)
  assert.doesNotMatch(component, /data-empty=/)
  // La cabecera de cada cortejo no lleva lápiz.
  const head = component.slice(component.indexOf('function CortejoHead'), component.indexOf('function CortejoHead') + 400)
  assert.doesNotMatch(head, /FrontPhotoEdit|CrossGuideDataEdit/)
  // Autor de la pieza (Autor:) frente al de la foto (Foto:).
  assert.match(component, /`\$\{makers\.length > 1 \? 'Autores' : 'Autor'\}: \$\{names\}`/)
  assert.match(component, /Foto: \{credit\}/)
  const page = read('app/hermandades/[slug]/page.js')
  assert.match(page, /splitCortejos\(\{ steps: chapterSteps, outings: h\.salidas \|\| \[\]/)
  assert.match(page, /placeInsignias\(h\.patrimonio \|\| \[\], chapterSteps/)
  assert.match(read('components/BrotherhoodChapterHeritage.js'), /id=\{piece\.slug \? `pieza-\$\{piece\.slug\}` : undefined\}/)
  assert.match(read('lib/supabase/brotherhoods.js'), /imagenIds: outingEntityLinks\.filter\(\(link\) => link\.outing_id === outing\.id\)/)
})

test('programa: mismas piezas y reglas, sin escribir nada aparte', () => {
  const loader = read('lib/supabase/holy-week-programme.js')
  assert.match(loader, /loadProgrammeCortejoExtras\(supabase, ids\)/)
  assert.match(loader, /placeInsignias\(extras\.insignias/)
  assert.match(loader, /if \(partial && opening !== 'cruz-de-guia'\) return items/)
  assert.match(loader, /opening === 'cruz-alzada'/)
  assert.match(loader, /title: 'Cruz alzada', href: '', photo: null, bands: \[\]/)
  assert.match(read('components/BrotherhoodChapterProcession.js'), /<CrossMarker label="Cruz alzada" \/>/)
  assert.match(loader, /find\(\(step\) => !step\.kind && step\.photo\)/)
  const extras = read('lib/supabase/holy-week-cortejo.js')
  assert.match(extras, /chooseCrossGuidePiece\(pieces\)/)
  assert.match(extras, /\.eq\('relation_type', 'cross_guide'\)/)
  assert.doesNotMatch(extras, /\.(insert|update|upsert|delete)\(/)
  const programme = read('components/HolyWeekProgramme.js')
  assert.match(programme, /data-contain=\{photo\.contain \? 'true' : undefined\}/)
  assert.match(programme, /step\.kind === 'insignias'/)
})

test('foto de portada de paso e insignia: solo editores, sin redirecciones, nada se borra', () => {
  const actions = read('app/panel/(protected)/hermandades/foto-portada-actions.js')
  assert.match(actions, /^'use server'/)
  assert.doesNotMatch(actions, /requirePanel(User|Editor)\(|redirect\(/)
  // Preparar, guardar, crédito y encuadre (#pasos-encuadre).
  assert.equal((actions.match(/const auth = await panelEditor\(\)\n  if \(auth\.error\) return auth/g) || []).length, 4)
  assert.match(actions, /panelEditor\(\{ editing: false \}\)/)
  // HC-AGENDA-LAPIZ-01: también la imagen titular, desde la Agenda.
  // HC-AGENDA-LAPIZ-02: y el cartel o la foto de un concierto.
  assert.match(actions, /const TYPES = \{ step: 'Paso', heritage_asset: 'Pieza', image: 'Imagen', event: 'Acto' \}/)
  assert.match(actions, /update\(\{ is_cover: false \}\)/)
  assert.match(actions, /assertStoredImageUpload\(/)
  assert.match(actions, /'front_cortejo_cover'/)
  assert.match(actions, /revalidateTag\('public-holy-week-programme'/)
  const sheet = read('components/panel/FrontPhotoSheet.js')
  assert.match(sheet, /step: \{[\s\S]*?idField: 'entity_id',/)
  assert.match(sheet, /piece: \{[\s\S]*?idField: 'entity_id',/)
})

test('contraste: con un color principal claro (La Macarena) el cortejo usa su tono oscuro', async () => {
  const { cortejoInkColor } = await import('../lib/processional-cortejo.js')
  assert.equal(cortejoInkColor('#D8C8A8', '#706857'), '#706857')
  assert.equal(cortejoInkColor('#153B69', '#0D2949'), '#153B69')
  assert.equal(cortejoInkColor('', '#0D2949'), '#0D2949')
  assert.match(read('app/hermandades/[slug]/page.js'), /'--brotherhood-ink': cortejoInkColor\(/)
  assert.match(read('components/BrotherhoodChapterProcession.module.css'), /\.music a \{\n  color: var\(--brotherhood-ink, var\(--brotherhood-primary, #153b69\)\);/)
})
